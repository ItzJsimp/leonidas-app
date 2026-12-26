import type { DraftId } from "~/composerDraftStore";
import { CalendarIcon, ListChecksIcon, MailIcon } from "lucide-react";

import { useAgendaEvents } from "~/components/calendar/useCalendar";
import { useMailboxes, useMailList } from "~/components/mail/useMail";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { useComposerThreadDraft } from "~/composerDraftStore";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentQuery } from "~/state/query";
import { taskBoardWorkspaceQuery } from "~/state/taskBoard";
import { Button } from "../ui/button";
import { buildDraftStarters } from "./draftStarters.logic";

const ICONS = { mail: MailIcon, calendar: CalendarIcon, task: ListChecksIcon };

/** Three starts above an empty message box. A tap fills the box and sends nothing. */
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
      aria-label="Example starts" // One row always. A phone scrolls it sideways, so the words stay readable.
      className="mt-4 flex justify-center gap-2 max-sm:pointer-events-auto max-sm:justify-start max-sm:overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {starters.map((starter) => {
        const Icon = ICONS[starter.kind];
        return (
          <li key={starter.label} className="min-w-0 max-sm:shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="pointer-events-auto max-w-full max-sm:h-11 max-sm:max-w-56"
              onClick={() => onPick(starter.prompt)}
            >
              <Icon aria-hidden="true" />
              <span className="truncate">{starter.label}</span>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
