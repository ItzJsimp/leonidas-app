import { useNavigate } from "@tanstack/react-router";
import { CheckIcon, GlobeIcon, SettingsIcon, MessageSquareIcon } from "lucide-react";
import { createContext, type ReactElement, type ReactNode, useContext, useState } from "react";

import { Button } from "~/components/ui/button";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "~/components/ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { wordById, wordSearchUrl } from "./wordHelp.logic";
import { useWordHelpStore } from "./wordHelpStore";
import type { WordEntry } from "./words";
import { useWordsAsk } from "./wordsAsk";

/** The reply a marked word sits in. "Ask AI more" sends it as context. */
export const WordReplyText = createContext("");

const NOT_SET_UP =
  "Ask AI more needs a free AI. Install a local model, or add a free key in Settings.";
const FAILED = "No answer came back. Try again in a moment.";

/** A small icon button with a tooltip. The label is also the accessible name. */
function IconAction({
  label,
  render,
  onClick,
  children,
}: {
  readonly label: string;
  readonly render?: ReactElement;
  readonly onClick?: () => void;
  readonly children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={label}
            onClick={onClick}
            {...(render ? { render } : {})}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipPopup>{label}</TooltipPopup>
    </Tooltip>
  );
}

/**
 * Plain meaning and actions and actions for one word. Used by the underline card and by Explain.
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
  const navigate = useNavigate();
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
      <div className="flex items-start justify-between gap-2">
        {title}
        <IconAction
          label="Word help settings"
          onClick={() =>
            void navigate({
              to: "/settings/appearance",
              hash: "word-help",
              hashScrollIntoView: false,
            })
          }
        >
          <SettingsIcon aria-hidden className="text-muted-foreground" />
        </IconAction>
      </div>
      <p>{entry.plain}</p>
      {more !== null && (
        <p className="max-h-48 overflow-y-auto text-muted-foreground" aria-live="polite">
          {more}
        </p>
      )}
      <div className="flex items-center gap-1 pt-1">
        {more === null && (
          <Button size="xs" disabled={asking} onClick={() => void askMore()}>
            <MessageSquareIcon aria-hidden />
            {asking ? "Asking..." : "Ask AI more"}
          </Button>
        )}
        <div className="ms-auto flex items-center gap-0.5">
          <IconAction
            label="Search the web"
            render={<a href={wordSearchUrl(entry)} target="_blank" rel="noreferrer noopener" />}
          >
            <GlobeIcon aria-hidden />
          </IconAction>
          <IconAction label="I know this" onClick={() => markKnown(entry.id)}>
            <CheckIcon aria-hidden />
          </IconAction>
        </div>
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
