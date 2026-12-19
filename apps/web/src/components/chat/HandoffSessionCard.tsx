import { observeResize } from "~/lib/observeResize";
import { cn } from "~/lib/utils";
import { downloadPlanAsTextFile } from "../../proposedPlan";
import type { OrchestrationV2TurnItem } from "@t3tools/contracts";
import { DownloadIcon, LinkIcon } from "lucide-react";
import { createContext, use, useEffect, useRef, useState } from "react";

import ChatMarkdown from "../ChatMarkdown";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  formatBriefTokens,
  formatHandoffTime,
  splitBriefSections,
  type HandoffSessions,
} from "./handoffSessions.logic";
import { TimelineRowCtx } from "./TimelineRowContext";

type HandoffItem = Extract<OrchestrationV2TurnItem, { type: "handoff" }>;

export interface HandoffFoldState {
  readonly sessions: HandoffSessions;
  /** True when the user unfolded the entries before the newest handoff. */
  readonly showPrevious: boolean;
  readonly hiddenCount: number;
  readonly onTogglePrevious: () => void;
}

export const HandoffFoldCtx = createContext<HandoffFoldState | null>(null);

let cardsOnScreen = 0;

/** Marks the page while a card is on screen, so a phone can move the help button off its text. */
function useMarkCardOnScreen() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const card = ref.current;
    if (!card || typeof IntersectionObserver === "undefined") return;
    let onScreen = false;
    const set = (next: boolean) => {
      if (next === onScreen) return;
      onScreen = next;
      cardsOnScreen += next ? 1 : -1;
      document.documentElement.toggleAttribute("data-handoff-card-visible", cardsOnScreen > 0);
    };
    const observer = new IntersectionObserver((entries) => set(entries.at(-1)!.isIntersecting));
    observer.observe(card);
    return () => {
      observer.disconnect();
      set(false);
    };
  }, []);
  return ref;
}

/** The brief as label-and-text rows. A long one is cut with a fade until the user opens it. */
function HandoffBriefRows(props: { readonly summary: string; readonly cwd: string | undefined }) {
  const clipRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const clip = clipRef.current;
    const content = contentRef.current;
    if (!clip || !content || expanded) return;
    return observeResize(content, () => setOverflows(content.offsetHeight > clip.clientHeight + 1));
  }, [expanded]);
  return (
    <>
      <div ref={clipRef} className={cn("relative mt-1", !expanded && "max-h-72 overflow-hidden")}>
        <div ref={contentRef} className="flex min-w-0 select-text flex-col gap-2 break-words">
          {splitBriefSections(props.summary).map((section) => (
            <div
              key={`${section.label}:${section.body}`}
              className="grid min-w-0 gap-x-3 sm:grid-cols-[4.5rem_minmax(0,1fr)]"
            >
              <span className="pt-0.5 text-xs text-muted-foreground">{section.label}</span>
              <div className="min-w-0 text-sm">
                <ChatMarkdown text={section.body} cwd={props.cwd} />
              </div>
            </div>
          ))}
        </div>
        {overflows && !expanded ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-linear-to-t from-card to-transparent"
          />
        ) : null}
      </div>
      {overflows ? (
        <Button
          size="compact"
          variant="ghost-muted"
          className="mt-1 max-sm:h-11"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
        >
          {expanded ? "Show less" : "Show full brief"}
        </Button>
      ) : null}
    </>
  );
}

/** The card a user handoff leaves in the chat: the brief that started the new session. */
export function HandoffSessionCard(props: {
  readonly item: HandoffItem;
  readonly createdAt: string;
}) {
  const { item } = props;
  const fold = use(HandoffFoldCtx);
  const ctx = use(TimelineRowCtx);
  const [briefOpen, setBriefOpen] = useState(true);
  const cardRef = useMarkCardOnScreen();
  const total = fold?.sessions.total ?? 2;
  const session = fold?.sessions.sessionByHandoffId.get(item.id) ?? total;
  const brief = item.brief;
  const meta = [
    brief ? `${brief.turnCount} turns` : null,
    brief
      ? `${formatBriefTokens(brief.tokensBefore)} to ${formatBriefTokens(brief.briefTokens)} tokens`
      : null,
    `handed off at ${formatHandoffTime(props.createdAt)}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const summary = item.summary ?? "";
  // Only the newest card folds the earlier sessions; older cards sit inside that fold.
  const canShowPrevious =
    fold !== null && session === fold.sessions.total && (fold.hiddenCount > 0 || fold.showPrevious);
  return (
    <section
      ref={cardRef}
      data-v2-item-type="handoff"
      aria-label={`Continued from session ${session - 1} of ${total}`}
      className="flex min-w-0 max-w-full flex-col gap-2 rounded-lg border border-border bg-card p-3 text-left"
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-48 items-start gap-2">
          <LinkIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-foreground">
              Continued from session {session - 1} of {total}
            </div>
            <div className="text-xs text-muted-foreground tabular-nums">{meta}</div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canShowPrevious ? (
            <Button
              size="compact"
              variant="outline"
              className="max-sm:h-11"
              onClick={fold.onTogglePrevious}
            >
              {fold.showPrevious ? `Hide session ${session - 1}` : `Show session ${session - 1}`}
            </Button>
          ) : null}
          <Button
            size="compact"
            variant="outline"
            className="max-sm:h-11"
            disabled={summary.length === 0}
            onClick={() => downloadPlanAsTextFile(`session-${session}-brief.md`, summary)}
          >
            <DownloadIcon aria-hidden="true" />
            Export
          </Button>
        </div>
      </div>
      {summary.length > 0 ? (
        <div className="min-w-0 border-t border-border/60 pt-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-2xs font-medium uppercase tracking-wider text-muted-foreground">
              Brief
            </span>
            <Button
              size="compact"
              variant="ghost-muted"
              className="max-sm:h-11"
              aria-expanded={briefOpen}
              onClick={() => setBriefOpen((open) => !open)}
            >
              {briefOpen ? "Hide" : "Show"}
            </Button>
          </div>
          {briefOpen ? <HandoffBriefRows summary={summary} cwd={ctx?.markdownCwd} /> : null}
          <div className="mt-2 flex flex-wrap gap-2">
            {[
              brief ? `Brief ${formatBriefTokens(brief.briefTokens)} · loaded` : null,
              "Deep notes · on request",
              "Earlier sessions · searchable",
            ].map((chip) =>
              chip ? (
                <Badge key={chip} variant="secondary" size="chip">
                  {chip}
                </Badge>
              ) : null,
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
