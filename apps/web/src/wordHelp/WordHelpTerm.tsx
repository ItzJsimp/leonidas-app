import { CheckIcon, ExternalLinkIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "~/components/ui/button";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "~/components/ui/popover";

import { wordById, wordSearchUrl } from "./wordHelp.logic";
import { useWordHelpStore } from "./wordHelpStore";

/** A marked word in an AI reply. Hover, click, focus or tap opens a card with its plain meaning. */
export function WordHelpTerm({
  id,
  children,
}: {
  readonly id: string;
  readonly children: ReactNode;
}) {
  const entry = wordById(id);
  const known = useWordHelpStore((state) => state.known.includes(id));
  const markKnown = useWordHelpStore((state) => state.markKnown);
  const markOpened = useWordHelpStore((state) => state.markOpened);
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
        <div className="flex flex-col gap-2 text-sm" data-slot="word-help-card">
          <PopoverTitle>{entry.term}</PopoverTitle>
          <p>{entry.plain}</p>
          <p className="border-l-2 border-border pl-2 text-muted-foreground italic">
            {entry.example}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              size="xs"
              variant="outline"
              render={<a href={wordSearchUrl(entry)} target="_blank" rel="noreferrer noopener" />}
            >
              Search the web
              <ExternalLinkIcon aria-hidden />
            </Button>
            <Button size="xs" variant="ghost" onClick={() => markKnown(id)}>
              <CheckIcon aria-hidden />I know this
            </Button>
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}
