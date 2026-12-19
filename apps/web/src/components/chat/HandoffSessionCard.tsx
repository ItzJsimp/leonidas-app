import type { OrchestrationV2TurnItem } from "@t3tools/contracts";
import { DownloadIcon, LinkIcon } from "lucide-react";
import { createContext, use, useState } from "react";

import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import {
  formatBriefTokens,
  formatHandoffTime,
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

function downloadBrief(summary: string, session: number) {
  const url = URL.createObjectURL(new Blob([summary], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `session-${session}-brief.md`;
  link.click();
  URL.revokeObjectURL(url);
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
            <Button size="compact" variant="outline" onClick={fold.onTogglePrevious}>
              {fold.showPrevious ? `Hide session ${session - 1}` : `Show session ${session - 1}`}
            </Button>
          ) : null}
          <Button
            size="compact"
            variant="outline"
            disabled={summary.length === 0}
            onClick={() => downloadBrief(summary, session)}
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
              aria-expanded={briefOpen}
              onClick={() => setBriefOpen((open) => !open)}
            >
              {briefOpen ? "Hide" : "Show"}
            </Button>
          </div>
          {briefOpen ? (
            <div className="mt-1 max-h-96 min-w-0 select-text overflow-y-auto break-words text-sm">
              <ChatMarkdown text={summary} cwd={ctx?.markdownCwd} />
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
