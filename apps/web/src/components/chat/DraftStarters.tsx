import type { DraftId } from "~/composerDraftStore";

import { useAgendaEvents } from "~/components/calendar/useCalendar";
import { useMailboxes, useMailList } from "~/components/mail/useMail";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { useComposerThreadDraft } from "~/composerDraftStore";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { taskBoardWorkspaceQuery } from "~/state/taskBoard";
import { Button } from "../ui/button";
import { buildDraftStarters } from "./draftStarters.logic";

/** Three quiet starts beside an empty message box. A tap fills the box and sends nothing. */
export function DraftStarters({
  draftId,
  onPick,
}: {
  draftId: DraftId;
  onPick: (prompt: string) => void;
}) {
  const hasText = useComposerThreadDraft(draftId).prompt.length > 0;
  const environmentId = usePrimaryEnvironmentId();
  const { scope, scopeReady } = useActiveAiosWorkspace();
  const mailbox = useMailboxes().data?.mailboxes[0]?.address ?? null;
  // The local copy only: opening a chat must not call Gmail.
  const mail = useMailList(mailbox, "", { cached: true }).data;
  const agenda = useAgendaEvents(7);
  const tasks = useEnvironmentQuery(
    environmentId && scopeReady ? taskBoardWorkspaceQuery({ environmentId, input: scope }) : null,
  ).data;

  // A tap would add to what the user already typed.
  if (hasText) return null;
  const starters = buildDraftStarters({
    mail: mail?.messages ?? [],
    events: agenda.data?.events ?? [],
    tasks: tasks?.tasks ?? [],
    now: agenda.now,
  });
  return (
    <ul
      aria-label="Example starts"
      // One row always. A phone scrolls it sideways, so the words stay readable.
      className="mt-2 flex max-sm:mt-0 justify-center max-sm:pointer-events-auto max-sm:justify-start max-sm:overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {starters.map((starter) => (
        <li
          key={starter.label}
          className="min-w-0 border-border border-l first:border-l-0 max-sm:shrink-0"
        >
          <Button
            type="button"
            variant="ghost-muted"
            size="sm"
            className="pointer-events-auto max-w-full max-sm:h-11 max-sm:max-w-56"
            onClick={() => onPick(starter.prompt)}
          >
            <span className="truncate">{starter.label}</span>
          </Button>
        </li>
      ))}
    </ul>
  );
}
