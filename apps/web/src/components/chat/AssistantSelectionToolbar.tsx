import { useOwnerWindow } from "~/lib/ownerWindow";
import {
  ASSISTANT_CITATION_MAX_TEXT_LENGTH,
  MessageId,
  type AssistantCitation,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { BookOpenIcon, QuoteIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  captureAssistantTextSelection,
  type AssistantCitationSourceAnchor,
} from "~/lib/assistantTextSelection";
import {
  isSelectionRectVisible,
  observeSelectionActions,
  resolveSelectionActionPosition,
  type SelectionActionPoint,
} from "~/lib/selectionActions";
import { useClientSettings } from "~/hooks/useSettings";
import { wordMatcherFor, parseFoundWords } from "~/wordHelp/wordHelp.logic";
import { WordCardBody } from "~/wordHelp/WordHelpTerm";
import { useWordHelpStore } from "~/wordHelp/wordHelpStore";
import type { WordEntry } from "~/wordHelp/words";
import { useWordsAsk } from "~/wordHelp/wordsAsk";
import { Button } from "../ui/button";

/** Explain shows for a short selection only: a word or a short phrase. */
const EXPLAIN_MAX_CHARS = 60;
const EXPLAIN_MAX_WORDS = 5;
const EXPLAIN_FAILED = "No explanation came back. Try again in a moment.";
const EXPLAIN_NOT_SET_UP =
  "Explain needs a free AI. Install a local model, or add a free key in Settings.";

export function AssistantSelectionToolbar({
  viewport,
  threadRef,
  onCite,
}: {
  viewport: HTMLElement | null;
  threadRef: ScopedThreadRef;
  onCite: (citation: AssistantCitation, sourceAnchor: AssistantCitationSourceAnchor) => boolean;
}) {
  const [selection, setSelection] = useState<{
    citation: AssistantCitation;
    position: SelectionActionPoint;
    sourceAnchor: AssistantCitationSourceAnchor;
  } | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [explained, setExplained] = useState<WordEntry | string | null>(null);
  const [explaining, setExplaining] = useState(false);
  const view = useOwnerWindow();
  const wordHelpLevel = useClientSettings((settings) => settings.wordHelpLevel);
  const askWords = useWordsAsk();
  const actionsRef = useRef<ReturnType<typeof observeSelectionActions> | null>(null);

  useLayoutEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar || !selection) return;
    const rect = toolbar.getBoundingClientRect();
    toolbar.style.left = `${Math.max(8, Math.min(selection.position.x, view.innerWidth - rect.width - 8))}px`;
    toolbar.style.top = `${Math.max(8, Math.min(selection.position.y, view.innerHeight - rect.height - 8))}px`;
  }); // Every render: the Explain card changes the height after the selection is set.

  useEffect(() => {
    if (!viewport) return;
    const clear = () => {
      setSelection(null);
      setExplained(null);
    };
    const update = (pointer: SelectionActionPoint | null) => {
      const nativeSelection = view.getSelection();
      const captured = captureAssistantTextSelection(viewport, nativeSelection);
      const messageId = captured?.source.dataset.assistantCitationSource;
      if (!captured || !messageId) {
        clear();
        return;
      }
      const rect = captured.range.getBoundingClientRect();
      const viewportRect = viewport.getBoundingClientRect();
      if (!isSelectionRectVisible(rect, [viewportRect])) {
        clear();
        return;
      }
      // A selection can cross blocks with different clipping ancestors.
      const common = captured.range.commonAncestorContainer;
      const walker = view.document.createTreeWalker(common, NodeFilter.SHOW_TEXT);
      let node = common.nodeType === Node.TEXT_NODE ? common : walker.nextNode();
      let visible = false;
      for (; node && !visible; node = walker.nextNode()) {
        if (!captured.range.intersectsNode(node)) continue;
        if (node.parentElement && getComputedStyle(node.parentElement).userSelect === "none")
          continue;
        const fragment = view.document.createRange();
        fragment.selectNodeContents(node);
        if (node === captured.range.startContainer) {
          fragment.setStart(node, captured.range.startOffset);
        }
        if (node === captured.range.endContainer) {
          fragment.setEnd(node, captured.range.endOffset);
        }
        if (!fragment.toString().trim()) continue;
        const lines = Array.from(fragment.getClientRects());
        if (!lines.some((line) => isSelectionRectVisible(line, [viewportRect]))) continue;
        const clips: Pick<DOMRect, "left" | "right" | "top" | "bottom">[] = [viewportRect];
        for (
          let element = node.parentElement;
          element && element !== viewport;
          element = element.parentElement
        ) {
          const style = getComputedStyle(element);
          const clipX = style.overflowX !== "visible";
          const clipY = style.overflowY !== "visible";
          if (!clipX && !clipY) continue;
          const bounds = element.getBoundingClientRect();
          const left = bounds.left + element.clientLeft;
          const top = bounds.top + element.clientTop;
          clips.push({
            left: clipX ? left : -Infinity,
            right: clipX ? left + element.clientWidth : Infinity,
            top: clipY ? top : -Infinity,
            bottom: clipY ? top + element.clientHeight : Infinity,
          });
        }
        visible = lines.some((line) => isSelectionRectVisible(line, clips));
      }
      if (!visible) {
        clear();
        return;
      }
      const rects = captured.range.getClientRects();
      const pointerOnText =
        pointer !== null &&
        Array.from(rects).some(
          (line) =>
            pointer.x >= line.left - 8 &&
            pointer.x <= line.right + 8 &&
            pointer.y >= line.top - 8 &&
            pointer.y <= line.bottom + 8,
        );
      setSelection({
        sourceAnchor: { source: captured.source, range: captured.range, viewport },
        citation: {
          version: 1,
          ...threadRef,
          messageId: MessageId.make(messageId),
          ...captured.selector,
        },
        position: resolveSelectionActionPosition({
          bounds: viewportRect,
          selectionRect: rects.item(rects.length - 1) ?? rect,
          pointer: pointerOnText ? pointer : null,
          viewport: { width: view.innerWidth, height: view.innerHeight },
        }),
      });
    };
    const actions = observeSelectionActions({
      element: viewport,
      getActionElement: () => toolbarRef.current,
      restoreAfterScroll: true,
      onSelection: update,
      onDismiss: clear,
    });
    actionsRef.current = actions;
    const focusActions = (event: KeyboardEvent) => {
      const toolbar = toolbarRef.current;
      if (
        event.key !== "Tab" ||
        event.shiftKey ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.isComposing ||
        event.defaultPrevented ||
        !toolbar ||
        toolbar.contains(event.target as Node)
      ) {
        return;
      }
      const first = toolbar.querySelector<HTMLButtonElement>("button:not(:disabled)");
      if (!first) return;
      event.preventDefault();
      event.stopPropagation();
      first.focus({ preventScroll: true });
    };
    view.document.addEventListener("keydown", focusActions, true);
    view.document.addEventListener("selectionchange", actions.selectionChanged);
    return () => {
      view.document.removeEventListener("keydown", focusActions, true);
      view.document.removeEventListener("selectionchange", actions.selectionChanged);
      actions.dispose();
      actionsRef.current = null;
    };
  }, [threadRef, viewport, view]);

  if (!selection) return null;
  const tooLong = selection.citation.text.length > ASSISTANT_CITATION_MAX_TEXT_LENGTH;
  const dismiss = () => {
    actionsRef.current?.cancel();
    setSelection(null);
    setExplained(null);
  };
  const phrase = selection.citation.text.trim();
  const canExplain =
    wordHelpLevel !== "off" &&
    phrase.length > 0 &&
    phrase.length <= EXPLAIN_MAX_CHARS &&
    phrase.split(/\s+/).length <= EXPLAIN_MAX_WORDS;
  const explain = async () => {
    if (wordHelpLevel === "off") return;
    const { found, addFound, markOpened } = useWordHelpStore.getState();
    const matcher = wordMatcherFor(wordHelpLevel, found);
    const show = (entry: WordEntry) => {
      markOpened(entry.id);
      setExplained(entry);
    };
    // A listed or cached word needs no model call.
    const listed = matcher.byForm.get(phrase.toLowerCase());
    if (listed) return show(listed.entry);
    setExplaining(true);
    const result = await askWords({
      kind: "explain",
      level: wordHelpLevel,
      term: phrase,
      text: selection.sourceAnchor.source.textContent ?? "",
    });
    setExplaining(false);
    const entry =
      result.status === "answered" && result.answer
        ? parseFoundWords(result.answer, wordHelpLevel, matcher)[0]
        : undefined;
    if (!entry) {
      setExplained(result.status === "not-set-up" ? EXPLAIN_NOT_SET_UP : EXPLAIN_FAILED);
      return;
    }
    addFound([entry]);
    show(entry);
  };
  const cite = () => {
    if (tooLong || !onCite(selection.citation, selection.sourceAnchor)) return false;
    view.getSelection()?.removeAllRanges();
    dismiss();
    return true;
  };
  return createPortal(
    <div
      ref={toolbarRef}
      className="fixed z-50 flex max-w-[calc(100vw-1rem)] flex-col items-start gap-2"
      style={{ left: selection.position.x, top: selection.position.y }}
      // Keep the text selected while the user works in the toolbar or the card.
      onPointerDown={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          dismiss();
        }
      }}
    >
      <div className="flex gap-1">
        <Button
          type="button"
          size="xs"
          variant="glass"
          disabled={tooLong}
          aria-label={
            tooLong ? "This text is too long to quote" : "Quote this text in your message"
          }
          onClick={cite}
        >
          <QuoteIcon aria-hidden="true" className="size-3.5" />
          {tooLong ? "Select less text" : "Quote"}
        </Button>
        {canExplain && (
          <Button
            type="button"
            size="xs"
            variant="glass"
            disabled={explaining}
            aria-label={`Explain ${phrase}`}
            onClick={() => void explain()}
          >
            <BookOpenIcon aria-hidden="true" className="size-3.5" />
            {explaining ? "Explaining..." : "Explain"}
          </Button>
        )}
      </div>
      {explained !== null && (
        <div
          role="dialog"
          aria-label={typeof explained === "string" ? "Explain" : explained.term}
          className="dropdown-glass w-80 max-w-[calc(100vw-2rem)] rounded-lg p-3 text-popover-foreground shadow-lg"
        >
          {typeof explained === "string" ? (
            <p className="text-sm">{explained}</p>
          ) : (
            <WordCardBody
              entry={explained}
              reply={selection.sourceAnchor.source.textContent ?? ""}
              title={<p className="font-semibold text-sm leading-none">{explained.term}</p>}
            />
          )}
        </div>
      )}
    </div>,
    view.document.body,
  );
}
