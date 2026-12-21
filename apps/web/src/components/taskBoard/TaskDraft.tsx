import {
  squashAtomCommandFailure,
  isAtomCommandInterrupted,
} from "@t3tools/client-runtime/state/runtime";
import type {
  EnvironmentId,
  TaskBoardTaskPriority,
  TaskBoardTaskStatus,
  TaskBoardTeamMember,
  TaskBoardWorkspaceProject,
} from "@t3tools/contracts";
import {
  CircleCheckIcon,
  Maximize2Icon,
  Minimize2Icon,
  SquareIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { useAtomValue } from "@effect/atom-react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Spinner } from "~/components/ui/spinner";
import { Textarea } from "~/components/ui/textarea";
import { workspaceScopeInput } from "~/components/workspace/aiosWorkspace.logic";
import { activeWorkspaceId } from "~/components/workspace/aiosWorkspaceStore";
import { taskBoardCardCreate } from "~/state/taskBoard";
import { useAtomCommand } from "~/state/use-atom-command";
import { cn } from "~/lib/utils";

import { OpenModeMenu } from "./TaskOpenMode";
import type { TaskDetailLayout } from "./TaskDetail";
import { Property, Section } from "./TaskDetailParts";
import {
  NEW_PROJECT,
  NO_PROJECT,
  draftCanSubmit,
  draftCheck,
  draftInput,
  withTrailingBlank,
  type TaskDraft,
} from "./taskDraft.logic";
import { priorityLabel, statusLabel } from "./taskBoard.logic";
import { failureText } from "./useTaskActions.logic";

const ANYONE = "__anyone__";
const STATUSES: ReadonlyArray<TaskBoardTaskStatus> = [
  "todo",
  "in_progress",
  "review",
  "blocked",
  "parked",
];
const PRIORITIES: ReadonlyArray<TaskBoardTaskPriority> = ["critical", "high", "medium", "low"];

function Pick(props: {
  readonly label: string;
  readonly value: string;
  readonly items: ReadonlyArray<{ readonly value: string; readonly label: string }>;
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
}) {
  return (
    <Select
      value={props.value}
      items={props.items}
      onValueChange={(value) => typeof value === "string" && props.onChange(value)}
    >
      <SelectTrigger size="sm" aria-label={props.label} disabled={props.disabled}>
        <SelectValue />
      </SelectTrigger>
      <SelectPopup>
        {props.items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

/**
 * A new task, shown in the same peek or page as an open task. The title takes focus and the
 * properties are rows to edit in place. The create check marks each Done-when item as you type.
 * Nothing is saved until Create task. The page holds the draft and the close rules.
 */
export function TaskDraftPanel(props: {
  readonly draft: TaskDraft;
  readonly onChange: (draft: TaskDraft) => void;
  /** Closes the draft. The page asks first when the draft has text. */
  readonly onClose: () => void;
  readonly discarding: boolean;
  readonly onKeepEditing: () => void;
  readonly onDiscard: () => void;
  readonly onCreated: () => void;
  readonly environmentId: EnvironmentId | null;
  readonly member: string;
  readonly team: ReadonlyArray<TaskBoardTeamMember>;
  readonly projects: ReadonlyArray<TaskBoardWorkspaceProject>;
  readonly layout: TaskDetailLayout;
}) {
  const { draft, layout, environmentId, onChange } = props;
  const runCreate = useAtomCommand(taskBoardCardCreate, { reportFailure: false });
  const canCreate = useAtomValue(taskBoardCardCreate.permissionAtom(environmentId));
  // After Create on a failed check, the footer asks: Fix items or Create anyway.
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const check = draftCheck(draft);
  const firstLoose = check.flags.indexOf(false);
  const touch = (patch: Partial<TaskDraft>) => {
    setConfirming(false);
    onChange({ ...draft, ...patch });
  };
  const tap = layout.sheet ? "min-h-11" : undefined;

  const statusItems = STATUSES.map((value) => ({ value, label: statusLabel(value) }));
  const priorityItems = PRIORITIES.map((value) => ({ value, label: priorityLabel(value) }));
  const projectItems = [
    { value: NO_PROJECT, label: "Inbox" },
    ...props.projects
      .filter((project) => project.slug !== "general")
      .map((project) => ({ value: project.slug, label: project.name })),
    { value: NEW_PROJECT, label: "New project…" },
  ];
  const ownerItems = [
    { value: ANYONE, label: "Anyone" },
    ...props.team
      .filter((person) => person.kind !== "agent")
      .map((person) => ({ value: person.slug ?? person.name, label: person.name })),
  ];
  if (draft.assignee && !ownerItems.some((item) => item.value === draft.assignee)) {
    ownerItems.push({ value: draft.assignee, label: draft.assignee });
  }

  const focusItem = (root: Element | null, index: number) =>
    root?.querySelectorAll<HTMLInputElement>("input[data-done-item]")[index]?.focus();

  const submit = async (override: boolean) => {
    if (!draftCanSubmit(draft) || environmentId === null || !canCreate || submitting) return;
    if (!override && !check.result.ok) {
      setConfirming(true);
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await runCreate({
      environmentId,
      input: {
        ...workspaceScopeInput(activeWorkspaceId(environmentId)),
        ...draftInput(draft, override),
        actor: props.member,
      },
    });
    setSubmitting(false);
    if (result._tag === "Success") {
      props.onCreated();
      return;
    }
    if (!isAtomCommandInterrupted(result)) {
      setConfirming(false);
      setError(
        failureText(squashAtomCommandFailure(result), "Could not create the task. Try again."),
      );
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit(false);
    } else if (
      event.key === "Escape" &&
      !event.defaultPrevented &&
      !(event.target as Element).closest("[role=listbox],[role=menu]")
    ) {
      props.onClose();
    }
  };

  const status: { readonly tone: "idle" | "ok" | "warn"; readonly text: string } =
    check.filled === 0
      ? { tone: "idle", text: "Add 2 to 6 Done-when items that a check can prove." }
      : check.result.ok
        ? { tone: "ok", text: `Ready · ${check.filled} of ${check.filled} items are testable` }
        : {
            tone: "warn",
            text:
              check.untestable > 0
                ? `${check.untestable} of ${check.filled} items are not testable`
                : (check.result.errors[0] ?? "The check did not pass."),
          };

  return (
    <section
      aria-label="New task"
      className="flex h-full min-h-0 flex-col bg-background text-foreground"
      onKeyDown={onKeyDown}
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-3">
        <h2 className="font-medium text-sm">New task</h2>
        <Badge variant="outline">Draft</Badge>
        <div className="ms-auto flex items-center gap-1">
          {layout.sheet ? null : (
            <>
              <OpenModeMenu value={layout.openIn} onChange={layout.onOpenInChange} />
              <Button
                variant="ghost-muted"
                size="icon-sm"
                aria-label={layout.fullPage ? "Back to the saved mode" : "Open as full page"}
                aria-pressed={layout.fullPage}
                onClick={layout.onToggleFullPage}
              >
                {layout.fullPage ? <Minimize2Icon /> : <Maximize2Icon />}
              </Button>
            </>
          )}
          <Button
            variant="ghost-muted"
            size="icon-sm"
            aria-label="Close draft"
            className={layout.sheet ? "size-11" : undefined}
            onClick={props.onClose}
          >
            <XIcon />
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
        <input
          autoFocus
          aria-label="Title"
          placeholder="What needs doing?"
          maxLength={256}
          value={draft.title}
          onChange={(event) => touch({ title: event.target.value })}
          className={cn(
            "w-full bg-transparent font-semibold text-xl leading-snug outline-none placeholder:text-muted-foreground/60",
            tap,
          )}
        />

        <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2">
          <Property label="Status">
            <Pick
              label="Status"
              value={draft.status}
              items={statusItems}
              onChange={(status) => touch({ status: status as TaskBoardTaskStatus })}
            />
          </Property>
          <Property label="Priority">
            <Pick
              label="Priority"
              value={draft.priority}
              items={priorityItems}
              onChange={(priority) => touch({ priority: priority as TaskBoardTaskPriority })}
            />
          </Property>
          <Property label="Project">
            <Pick
              label="Project"
              value={
                projectItems.some((i) => i.value === draft.projectSlug)
                  ? draft.projectSlug
                  : NO_PROJECT
              }
              items={projectItems}
              onChange={(projectSlug) => touch({ projectSlug })}
            />
          </Property>
          {draft.projectSlug === NEW_PROJECT ? (
            <Property label="Project name">
              <Input
                size="sm"
                aria-label="Project name"
                placeholder="Weekly planning"
                maxLength={80}
                value={draft.newProject}
                onChange={(event) => touch({ newProject: event.target.value })}
              />
            </Property>
          ) : null}
          <Property label="Owner">
            <Pick
              label="Owner"
              value={draft.assignee || ANYONE}
              items={ownerItems}
              onChange={(owner) => touch({ assignee: owner === ANYONE ? "" : owner })}
            />
          </Property>
          <Property label="Due">
            <Input
              size="sm"
              type="date"
              aria-label="Due date"
              value={draft.due}
              onChange={(event) => touch({ due: event.target.value })}
            />
          </Property>
        </dl>

        <Section title="Done when">
          <ul className="flex flex-col gap-1" aria-label="Done when items">
            {draft.items.map((item, index) => {
              const flag = check.flags[index];
              return (
                // oxlint-disable-next-line react/no-array-index-key -- rows have no id; they only append or drop at the end
                <li key={index} className="flex flex-col gap-1">
                  <div
                    className={cn(
                      "flex items-center gap-2 rounded-lg border border-transparent px-2",
                      flag === false && "border-warning/40 bg-warning/8",
                    )}
                  >
                    <SquareIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <input
                      data-done-item
                      aria-label={`Done when item ${index + 1}`}
                      placeholder="Add an item a check can prove"
                      value={item}
                      maxLength={500}
                      onChange={(event) =>
                        touch({
                          items: withTrailingBlank(
                            draft.items.map((row, at) => (at === index ? event.target.value : row)),
                          ),
                        })
                      }
                      onKeyDown={(event) => {
                        const root = event.currentTarget.closest("ul");
                        if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
                          event.preventDefault();
                          focusItem(root, index + 1);
                        } else if (event.key === "Backspace" && item === "" && index > 0) {
                          event.preventDefault();
                          touch({
                            items: withTrailingBlank(draft.items.filter((_, at) => at !== index)),
                          });
                          focusItem(root, index - 1);
                        }
                      }}
                      className={cn(
                        "min-w-0 flex-1 bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground/60",
                        tap,
                      )}
                    />
                    {flag === true ? (
                      <CircleCheckIcon
                        aria-label="Testable"
                        className="size-4 shrink-0 text-success-foreground"
                      />
                    ) : flag === false ? (
                      <TriangleAlertIcon
                        aria-label="Not testable"
                        className="size-4 shrink-0 text-warning-foreground"
                      />
                    ) : null}
                  </div>
                  {index === firstLoose ? (
                    <p className="ps-8 text-warning-foreground text-xs" role="status">
                      Not testable. Name a command, a file, a number or a visible result. For
                      example: <code className="font-mono">vp test run csv.test.ts</code> exits 0.
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Section>

        <Section title="Context">
          <Textarea
            size="sm"
            aria-label="Context"
            placeholder="Add context, links and files"
            value={draft.context}
            onChange={(event) => touch({ context: event.target.value })}
          />
        </Section>
      </div>

      <DraftFooter tone={props.discarding ? "warn" : confirming ? "warn" : status.tone}>
        {props.discarding ? (
          <>
            <p className="min-w-0 flex-1 text-sm">
              <strong className="font-medium">Discard this draft?</strong>{" "}
              <span className="text-muted-foreground">The text you typed is not saved.</span>
            </p>
            <Button variant="outline" size="sm" className={tap} onClick={props.onKeepEditing}>
              Keep editing
            </Button>
            <Button
              variant="destructive-outline"
              size="sm"
              className={tap}
              onClick={props.onDiscard}
            >
              Discard
            </Button>
          </>
        ) : (
          <>
            <p
              role="status"
              className={cn(
                "min-w-0 flex-1 text-sm",
                status.tone === "warn" && "text-warning-foreground",
                status.tone === "ok" && "text-success-foreground",
                status.tone === "idle" && "text-muted-foreground",
              )}
            >
              {error ?? status.text}
              {confirming ? (
                <span className="block text-muted-foreground text-xs">
                  An agent cannot prove these items. The task gets a Check skipped flag.
                </span>
              ) : null}
            </p>
            {confirming ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className={tap}
                  disabled={submitting}
                  onClick={() => void submit(true)}
                >
                  {submitting ? <Spinner /> : null}
                  Create anyway
                </Button>
                <Button
                  size="sm"
                  className={tap}
                  onClick={() => {
                    setConfirming(false);
                    focusItem(
                      document.querySelector("[aria-label='Done when items']"),
                      Math.max(firstLoose, 0),
                    );
                  }}
                >
                  Fix items
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                className={tap}
                aria-keyshortcuts="Control+Enter"
                disabled={!draftCanSubmit(draft) || !canCreate || submitting}
                onClick={() => void submit(false)}
              >
                {submitting ? <Spinner /> : null}
                Create task
              </Button>
            )}
          </>
        )}
      </DraftFooter>
    </section>
  );
}

function DraftFooter(props: {
  readonly tone: "idle" | "ok" | "warn";
  readonly children: ReactNode;
}) {
  return (
    <footer
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-2 border-t py-3 pb-safe pl-4 pr-16",
        props.tone === "warn" ? "border-warning/40 bg-warning/8" : "border-border",
      )}
    >
      {props.children}
    </footer>
  );
}
