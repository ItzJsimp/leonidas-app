import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export interface DictationPreviewMeta {
  readonly text: string;
  readonly active: boolean;
}

export interface DictationPreviewState {
  readonly text: string;
  readonly active: boolean;
  /** Document offset where the live Dictation preview is anchored while active. */
  readonly anchor: number | null;
}

export const dictationPreviewKey = new PluginKey<DictationPreviewState>("dictationPreview");

function clampPos(pos: number, docSize: number): number {
  if (docSize <= 2) return Math.min(1, docSize);
  return Math.max(1, Math.min(pos, docSize - 1));
}

function needsLeadingSpace(
  doc: { textBetween: (from: number, to: number) => string },
  pos: number,
): boolean {
  if (pos <= 1) return false;
  const before = doc.textBetween(Math.max(1, pos - 1), pos);
  return before.length > 0 && !/\s/.test(before);
}

/**
 * Renders muted inline Dictation preview at the composer caret without mutating
 * the ProseMirror document, draft store, or undo history.
 */
export function createDictationPreviewPlugin(): Plugin<DictationPreviewState> {
  return new Plugin<DictationPreviewState>({
    key: dictationPreviewKey,
    state: {
      init: (): DictationPreviewState => ({ text: "", active: false, anchor: null }),
      apply(tr, prev, _oldState, newState): DictationPreviewState {
        const meta = tr.getMeta(dictationPreviewKey) as DictationPreviewMeta | undefined;
        let anchor = prev.anchor;
        if (anchor !== null && tr.docChanged) {
          anchor = clampPos(tr.mapping.map(anchor, 1), newState.doc.content.size);
        }
        if (meta !== undefined) {
          const text = meta.text;
          const active = meta.active || text.length > 0;
          if (!active) {
            return { text: "", active: false, anchor: null };
          }
          const nextAnchor = anchor ?? clampPos(newState.selection.from, newState.doc.content.size);
          return { text, active: true, anchor: nextAnchor };
        }
        return { ...prev, anchor };
      },
    },
    props: {
      decorations(state) {
        const current = dictationPreviewKey.getState(state);
        if (!current || !current.text || current.anchor === null) {
          return DecorationSet.empty;
        }
        const pos = clampPos(current.anchor, state.doc.content.size);
        const prefix = needsLeadingSpace(state.doc, pos) ? " " : "";
        const display = `${prefix}${current.text}`;
        return DecorationSet.create(state.doc, [
          Decoration.widget(
            pos,
            () => {
              const span = document.createElement("span");
              span.className = "pointer-events-none select-none text-placeholder/75";
              span.dataset.dictationPreview = "true";
              span.setAttribute("aria-live", "polite");
              span.textContent = display;
              return span;
            },
            { side: 1, key: `dictation:${pos}:${display}`, ignoreSelection: true },
          ),
        ]);
      },
    },
  });
}
