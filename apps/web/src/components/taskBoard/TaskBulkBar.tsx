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

const STATUSES: ReadonlyArray<TaskBoardTaskStatus> = [
  "todo",
  "in_progress",
  "review",
  "blocked",
  "done",
];

const PRIORITIES: ReadonlyArray<TaskBoardTaskPriority> = ["critical", "high", "medium", "low"];

/** Acts on the checked rows: set status or priority, park, retire or move, then offers one Undo. */
export function TaskBulkBar(props: {
  readonly environmentId: EnvironmentId | null;
  readonly member: string;
  readonly checked: ReadonlySet<string>;
  readonly entries: ReadonlyArray<RailEntry>;
  readonly team: ReadonlyArray<TaskBoardTeamMember>;
  readonly now: number;
  readonly onClear: () => void;
  readonly onChanged: () => void;
}) {
  const { environmentId, member, checked, onClear, onChanged } = props;
  const run = useAtomCommand(taskBoardApplyChangeSet, { reportFailure: false });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [ledgerId, setLedgerId] = useState<string | null>(null);

  const send = async (input: {
    mode: "apply" | "undo";
    action?: BulkAction;
    ledgerId?: string;
  }) => {
    if (environmentId === null) return;
    setBusy(true);
    const result = await run({
      environmentId,
      input: {
        ...workspaceScopeInput(activeWorkspaceId(environmentId)),
        actor: member,
        mode: input.mode,
        ...(input.action ? { changes: bulkChanges([...checked], input.action) } : {}),
        ...(input.ledgerId ? { ledgerId: input.ledgerId } : {}),
      },
    });
    setBusy(false);
    onChanged();
    if (result._tag !== "Success") {
      if (!isAtomCommandInterrupted(result)) {
        setNote(failureText(squashAtomCommandFailure(result), "The change failed. Try again."));
      }
      return;
    }
    if (input.mode === "undo") {
      const restored = result.value.rows.filter((row) => row.outcome === "restored").length;
      setNote(`Undone: ${restored} restored.`);
      setLedgerId(null);
      return;
    }
    const { changed, refused, firstReason } = summarizeChangeSet(result.value.rows);
    setNote(
      refused > 0
        ? `Changed ${changed}, refused ${refused}: ${firstReason}`
        : `Changed ${changed}.`,
    );
    setLedgerId(result.value.ledgerId);
    if (refused === 0) onClear();
  };

  const apply = (action: BulkAction) => void send({ mode: "apply", action });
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
                <MenuItem key={status} onClick={() => apply({ kind: "status", status })}>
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
                <MenuItem key={priority} onClick={() => apply({ kind: "priority", priority })}>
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
                  onClick={() => apply({ kind: "due", due: bulkDueFor(preset.days, props.now) })}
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
                  onClick={() => apply({ kind: "assignee", assignee: item.value })}
                >
                  {item.label}
                </MenuItem>
              ))}
              <MenuItem onClick={() => apply({ kind: "assignee", assignee: null })}>
                Anyone (available to take)
              </MenuItem>
            </MenuPopup>
          </Menu>
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() => apply({ kind: "status", status: "parked" })}
          >
            Park
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() => apply({ kind: "status", status: "retired" })}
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
                      onClick={() => apply({ kind: "project", slug: entry.slug })}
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
              <MenuItem onClick={() => apply({ kind: "project", slug: null })}>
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
      {ledgerId !== null ? (
        <Button
          size="xs"
          variant="link"
          disabled={busy}
          onClick={() => void send({ mode: "undo", ledgerId })}
        >
          Undo
        </Button>
      ) : null}
    </div>
  );
}
