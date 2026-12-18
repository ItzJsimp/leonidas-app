import type { TaskBoardTask } from "@t3tools/contracts";
import { taskChats } from "@t3tools/shared/taskPresence";
import { MessageSquareIcon } from "lucide-react";

import { Badge } from "~/components/ui/badge";
import { useThreadShells } from "~/state/entities";

import { Section } from "./TaskDetailParts";
import type { TaskActions } from "./taskBoard.types";

const STATUS_VARIANT = {
  running: "solid-info",
  waiting: "solid-warning",
  idle: "outline",
} as const;
const STATUS_LABEL = { running: "Working now", waiting: "Waiting for you", idle: "Idle" } as const;

/** Every chat linked to the task: its title, model and run state, one tap to open it. */
export function TaskChats(props: {
  readonly task: Pick<TaskBoardTask, "threadIds" | "claimedAgent">;
  readonly actions: Pick<TaskActions, "openChat">;
}) {
  const shells = useThreadShells();
  const chats = taskChats(props.task, new Map(shells.map((shell) => [shell.id as string, shell])));
  if (chats.length === 0) return null;
  return (
    <Section title="Chats">
      <ul className="flex flex-col gap-1" aria-label="Linked chats">
        {chats.map((chat) => (
          <li key={chat.threadId}>
            <button
              type="button"
              className="flex min-h-11 w-full min-w-0 items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-ring sm:min-h-8"
              onClick={() => props.actions.openChat(chat.threadId)}
            >
              <MessageSquareIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{chat.title}</span>
                <span className="block truncate text-muted-foreground text-xs">{chat.model}</span>
              </span>
              <Badge variant={STATUS_VARIANT[chat.status]} size="sm">
                {STATUS_LABEL[chat.status]}
              </Badge>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
