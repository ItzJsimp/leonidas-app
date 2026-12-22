import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type {
  EnvironmentId,
  TaskBoardTaskPriority,
  TaskBoardTaskStatus,
  TaskBoardTeamMember,
} from "@t3tools/contracts";
import { useState } from "react";

import { workspaceScopeInput } from "~/components/workspace/aiosWorkspace.logic";
import { activeWorkspaceId } from "~/components/workspace/aiosWorkspaceStore";
import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "~/components/ui/menu";
import { taskBoardApplyChangeSet } from "~/state/taskBoard";
import { useAtomCommand } from "~/state/use-atom-command";

import {
  BULK_DUE_PRESETS,
  bulkChanges,
  bulkDueFor,
  summarizeChangeSet,
  type BulkAction,
} from "./bulkSelect.logic";
import { ownerPickerItems } from "./owner.logic";
import { priorityLabel, statusLabel } from "./taskBoard.logic";
import { capBadge, type RailEntry } from "./tasksPage.logic";
import { failureText } from "./useTaskActions.logic";
import type { TaskUndo } from "./useTaskUndo";

const STATUSES: ReadonlyArray<TaskBoardTaskStatus> = [
  "todo",
  "in_progress",
  "review",
  "blocked",
  "done",
];

const PRIORITIES: ReadonlyArray<TaskBoardTaskPriority> = ["critical", "high", "medium", "low"];

/** Acts on the checked rows: set status or priority, park, retire or move, then records one undo step. */
export function TaskBulkBar(props: {
  readonly environmentId: EnvironmentId | null;
  readonly member: string;
  readonly checked: ReadonlySet<string>;
  readonly entries: ReadonlyArray<RailEntry>;
  readonly team: ReadonlyArray<TaskBoardTeamMember>;
  readonly now: number;
  readonly onClear: () => void;
  readonly onChanged: () => void;
  readonly undo: TaskUndo;
}) {
  const { environmentId, member, checked, onClear, onChanged, undo } = props;
  const run = useAtomCommand(taskBoardApplyChangeSet, { reportFailure: false });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // Sends one change set. Resolves the rows' outcome counts, or null when the call failed.
  const send = async (input: {
    ids?: ReadonlyArray<string>;
    action?: BulkAction;
    ledgerId?: string;
  }) => {
    if (environmentId === null) return null;
    setBusy(true);
    const result = await run({
      environmentId,
      input: {
        ...workspaceScopeInput(activeWorkspaceId(environmentId)),
        actor: member,
        mode: input.ledgerId ? "undo" : "apply",
        ...(input.ids && input.action ? { changes: bulkChanges(input.ids, input.action) } : {}),
        ...(input.ledgerId ? { ledgerId: input.ledgerId } : {}),
      },
    });
    setBusy(false);
    onChanged();
    if (result._tag !== "Success") {
      if (!isAtomCommandInterrupted(result)) {
        setNote(failureText(squashAtomCommandFailure(result), "The change failed. Try again."));
      }
      return null;
    }
    return result.value;
  };

  // A bulk edit is one undo step: undo restores every card of its ledger, redo applies it again.
  const apply = async (action: BulkAction) => {
    const ids = [...checked];
    const first = await send({ ids, action });
    if (!first) return;
    const { changed, refused, firstReason } = summarizeChangeSet(first.rows);
    setNote(refused > 0 ? `Changed ${changed}, refused ${refused}: ${firstReason ?? ""}` : null);
    if (refused === 0) onClear();
    if (changed === 0 || first.ledgerId === null) return;
    let ledgerId = first.ledgerId;
    undo.record(`${changed} ${changed === 1 ? "task" : "tasks"} changed`, {
      undo: async () => {
        const back = await send({ ledgerId });
        return back !== null && back.rows.some((row) => row.outcome === "restored");
      },
      redo: async () => {
        const again = await send({ ids, action });
        if (!again) return false;
        if (again.ledgerId === null) return false;
        ledgerId = again.ledgerId;
        return again.rows.some((row) => row.outcome === "changed");
      },
    });
  };

  if (checked.size === 0 && note === null) return null;

  return (
    <div
      role="region"
      aria-label="Bulk actions"
      // Floats over the rows so a selection never pushes the table down. Enters with a short rise.
      className="absolute bottom-4 left-1/2 z-20 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-xl border border-border bg-popover px-3 py-2 text-popover-foreground text-sm shadow-lg transition-[opacity,translate] duration-150 starting:translate-y-3 starting:opacity-0 motion-reduce:transition-none"
    >
      {checked.size > 0 ? (
        <>
          <span className="font-medium tabular-nums">{checked.size} selected</span>
          <Menu>
            <MenuTrigger render={<Button size="xs" variant="outline" disabled={busy} />}>
              Set status
            </MenuTrigger>
            <MenuPopup align="start">
              {STATUSES.map((status) => (
                <MenuItem key={status} onClick={() => void apply({ kind: "status", status })}>
                  {statusLabel(status)}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
          <Menu>
            <MenuTrigger render={<Button size="xs" variant="outline" disabled={busy} />}>
              Set priority
            </MenuTrigger>
            <MenuPopup align="start">
              {PRIORITIES.map((priority) => (
                <MenuItem key={priority} onClick={() => void apply({ kind: "priority", priority })}>
                  {priorityLabel(priority)}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
          <Menu>
            <MenuTrigger render={<Button size="xs" variant="outline" disabled={busy} />}>
              Set due
            </MenuTrigger>
            <MenuPopup align="start">
              {BULK_DUE_PRESETS.map((preset) => (
                <MenuItem
                  key={preset.label}
                  onClick={() =>
                    void apply({ kind: "due", due: bulkDueFor(preset.days, props.now) })
                  }
                >
                  {preset.label}
                </MenuItem>
              ))}
            </MenuPopup>
          </Menu>
          <Menu>
            <MenuTrigger render={<Button size="xs" variant="outline" disabled={busy} />}>
              Assign to
            </MenuTrigger>
            <MenuPopup align="start">
              {ownerPickerItems(props.team, null).map((item) => (
                <MenuItem
                  key={item.value}
                  onClick={() => void apply({ kind: "assignee", assignee: item.value })}
                >
                  {item.label}
                </MenuItem>
              ))}
              <MenuItem onClick={() => void apply({ kind: "assignee", assignee: null })}>
                Anyone (available to take)
              </MenuItem>
            </MenuPopup>
          </Menu>
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() => void apply({ kind: "status", status: "parked" })}
          >
            Park
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() => void apply({ kind: "status", status: "retired" })}
          >
            Retire
          </Button>
          <Menu>
            <MenuTrigger render={<Button size="xs" variant="outline" disabled={busy} />}>
              Move to project
            </MenuTrigger>
            <MenuPopup align="start">
              {props.entries
                .filter((entry) => entry.slug !== "general")
                .map((entry) => {
                  const badge = capBadge(entry);
                  return (
                    <MenuItem
                      key={entry.slug}
                      disabled={badge?.tone === "full"}
                      onClick={() => void apply({ kind: "project", slug: entry.slug })}
                    >
                      {entry.name}
                      {badge ? (
                        <span className="ml-auto pl-3 text-xs text-muted-foreground tabular-nums">
                          {badge.tone === "full" ? "full" : badge.label}
                        </span>
                      ) : null}
                    </MenuItem>
                  );
                })}
              <MenuSeparator />
              <MenuItem onClick={() => void apply({ kind: "project", slug: null })}>
                No project (Inbox)
              </MenuItem>
            </MenuPopup>
          </Menu>
          <Button size="xs" variant="ghost" disabled={busy} onClick={onClear}>
            Clear
          </Button>
        </>
      ) : null}
      {note !== null ? (
        <span role="status" className="text-2xs text-muted-foreground">
          {note}
        </span>
      ) : null}
    </div>
  );
}
