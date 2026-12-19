import { CheckIcon, ExternalLinkIcon, SparklesIcon } from "lucide-react";
import { createContext, type ReactNode, useContext, useState } from "react";

import { Button } from "~/components/ui/button";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "~/components/ui/popover";

import { wordById, wordSearchUrl } from "./wordHelp.logic";
import { useWordHelpStore } from "./wordHelpStore";
import type { WordEntry } from "./words";
import { useWordsAsk } from "./wordsAsk";

/** The reply a marked word sits in. "Ask AI more" sends it as context. */
export const WordReplyText = createContext("");

const NOT_SET_UP =
  "Ask AI more needs a free AI. Install a local model, or add a free key in Settings.";
const FAILED = "No answer came back. Try again in a moment.";

/**
 * Plain meaning, example and actions for one word. Used by the underline card and by Explain.
 * `title` is a PopoverTitle inside a Popover, and a plain heading outside one.
 */
export function WordCardBody({
  entry,
  reply,
  title,
}: {
  readonly entry: WordEntry;
  readonly reply: string;
  readonly title: ReactNode;
}) {
  const markKnown = useWordHelpStore((state) => state.markKnown);
  const ask = useWordsAsk();
  const [more, setMore] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const askMore = async () => {
    setAsking(true);
    const result = await ask({ kind: "more", level: entry.level, term: entry.term, text: reply });
    setAsking(false);
    setMore(
      result.status === "answered" && result.answer
        ? result.answer
        : result.status === "not-set-up"
          ? NOT_SET_UP
          : FAILED,
    );
  };
  return (
    <div className="flex flex-col gap-2 text-sm" data-slot="word-help-card">
      {title}
      <p>{entry.plain}</p>
      <p className="border-l-2 border-border pl-2 text-muted-foreground italic">{entry.example}</p>
      {more !== null && (
        <p className="max-h-48 overflow-y-auto text-muted-foreground" aria-live="polite">
          {more}
        </p>
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        {more === null && (
          <Button size="xs" variant="outline" disabled={asking} onClick={() => void askMore()}>
            <SparklesIcon aria-hidden />
            {asking ? "Asking..." : "Ask AI more"}
          </Button>
        )}
        <Button
          size="xs"
          variant="outline"
          render={<a href={wordSearchUrl(entry)} target="_blank" rel="noreferrer noopener" />}
        >
          Search the web
          <ExternalLinkIcon aria-hidden />
        </Button>
        <Button size="xs" variant="ghost" onClick={() => markKnown(entry.id)}>
          <CheckIcon aria-hidden />I know this
        </Button>
      </div>
    </div>
  );
}

/** A marked word in an AI reply. Hover, click, focus or tap opens a card with its plain meaning. */
export function WordHelpTerm({
  id,
  children,
}: {
  readonly id: string;
  readonly children: ReactNode;
}) {
  const found = useWordHelpStore((state) => state.found);
  const entry = wordById(id, found);
  const known = useWordHelpStore((state) => state.known.includes(id));
  const markOpened = useWordHelpStore((state) => state.markOpened);
  const reply = useContext(WordReplyText);
  if (!entry || known) return <>{children}</>;
  return (
    <Popover onOpenChange={(open) => open && markOpened(id)}>
      <PopoverTrigger
        openOnHover
        delay={350}
        nativeButton={false}
        render={<abbr role="button" tabIndex={0} data-word-help={id} className="word-help-term" />}
      >
        {children}
      </PopoverTrigger>
      <PopoverPopup width="sm" padding="compact" side="top">
        <WordCardBody
          entry={entry}
          reply={reply}
          title={<PopoverTitle>{entry.term}</PopoverTitle>}
        />
      </PopoverPopup>
    </Popover>
  );
}
