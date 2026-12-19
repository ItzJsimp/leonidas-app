import type { TaskBoardTask } from "@t3tools/contracts";
import { taskChats } from "@t3tools/shared/taskPresence";
import { PlayIcon } from "lucide-react";

import { Button } from "~/components/ui/button";
import { useThreadShells } from "~/state/entities";

import { Section } from "./TaskDetailParts";
import type { TaskActions } from "./taskBoard.types";

/** Where the work stopped, and one tap back into the chat that did it. */
export function TaskStoppingPoint(props: {
  readonly text: string;
  readonly task: Pick<TaskBoardTask, "threadIds" | "claimedAgent">;
  readonly actions: Pick<TaskActions, "openChat">;
}) {
  const shells = useThreadShells();
  const chats = taskChats(props.task, new Map(shells.map((shell) => [shell.id as string, shell])));
  // A chat that works now first, else the newest linked chat.
  const target = chats.find((chat) => chat.status !== "idle") ?? chats.at(-1);
  return (
    <Section title="Stopping point">
      <p className="whitespace-pre-wrap text-sm">{props.text}</p>
      {target ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-2 min-h-11 self-start sm:min-h-8"
          onClick={() => props.actions.openChat(target.threadId)}
        >
          <PlayIcon className="size-4" aria-hidden />
          Continue
        </Button>
      ) : null}
    </Section>
  );
}
