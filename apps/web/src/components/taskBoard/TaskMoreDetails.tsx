import { RotateCcwIcon, UsersIcon } from "lucide-react";
import { ownerOf, ownerPickerItems, ownerPickerValue } from "./owner.logic";
import { taskPrivateArea } from "./privateArea.logic";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { MiddleTruncate } from "~/components/ui/middle-truncate";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Spinner } from "~/components/ui/spinner";
import { Switch } from "~/components/ui/switch";
import { Fold } from "./Fold";
import { relativeTime, type TaskView } from "./taskBoard.logic";
import { Property, Section, Source } from "./TaskDetailParts";
import type { TaskActions, TaskContext } from "./taskBoard.types";

// Markdown is a large module; load it only when a task with a description is opened.

const NO_PROJECT_VALUE = "__no-project__";
const ANYONE_VALUE = "__anyone__";
const PUBLIC_VALUE = "__public__";

export function TaskMoreDetails(props: {
  readonly task: TaskView;
  readonly context: TaskContext;
  readonly actions: TaskActions;
  readonly busy: boolean;
}) {
  const { task, context, actions, busy } = props;
  const owner = ownerOf(task, context.team);
  const ownerItems = ownerPickerItems(context.team, owner).concat({
    value: ANYONE_VALUE,
    label: "Anyone (available to take)",
  });
  const ownerValue = ownerPickerValue(context.team, owner);
  const privateArea = taskPrivateArea(task);
  const privateItems = [
    { value: PUBLIC_VALUE, label: "No (every Member reads it)" },
    ...context.areas.map((area) => ({ value: area.slug, label: `Private in ${area.name}` })),
    ...(privateArea && !context.areas.some((area) => area.slug === privateArea)
      ? [{ value: privateArea, label: `Private in ${privateArea}` }]
      : []),
  ];
  const canShare = actions.canShare(task);
  const linkedSlug = task.section === "general" ? null : task.section;
  const projectName =
    context.projects.find((project) => project.slug === task.section)?.name ?? task.project;
  const agent = task.claimedAgent;
  const projectItems = [
    { value: NO_PROJECT_VALUE, label: "No project" },
    ...context.projects.map((project) => ({ value: project.slug, label: project.name })),
  ];
  if (linkedSlug !== null && !projectItems.some((item) => item.value === linkedSlug)) {
    projectItems.push({ value: linkedSlug, label: task.project });
  }

  return (
    <Fold title="More details">
      <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2">
        <Property label="Linked project">
          <Select
            value={linkedSlug ?? NO_PROJECT_VALUE}
            items={projectItems}
            onValueChange={(value) => {
              if (!value) return;
              const next = value === NO_PROJECT_VALUE ? null : value;
              if (next !== linkedSlug) actions.linkProject(task, next);
            }}
          >
            <SelectTrigger size="sm" aria-label="Linked project" disabled={busy}>
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {projectItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </Property>
        <Property label="Owner">
          <Select
            value={ownerValue ?? ANYONE_VALUE}
            items={ownerItems}
            onValueChange={(value) => {
              if (!value) return;
              const next = value === ANYONE_VALUE ? null : value;
              if (next !== ownerValue) actions.setAssignee(task, next);
            }}
          >
            <SelectTrigger size="sm" aria-label="Owner" disabled={busy || !actions.canEdit}>
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {ownerItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </Property>
        {context.areas.length > 0 || privateArea ? (
          <Property label="Private">
            <Select
              value={privateArea ?? PUBLIC_VALUE}
              items={privateItems}
              onValueChange={(value) => {
                if (!value) return;
                const next = value === PUBLIC_VALUE ? null : value;
                if (next !== privateArea) actions.setPrivateArea(task, next);
              }}
            >
              <SelectTrigger size="sm" aria-label="Private" disabled={busy || !actions.canEdit}>
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                {privateItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </Property>
        ) : null}
        <Property label="Taken by">
          {task.claimedBy ? (
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="wrap-anywhere">
                {task.claimedBy}
                {task.claimedAt ? (
                  <span className="text-muted-foreground">
                    {" "}
                    · {relativeTime(task.claimedAt, context.now)}
                  </span>
                ) : null}
              </span>
              {agent ? (
                <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-muted-foreground text-xs">
                  {agent.providerInstanceId ? <span>{agent.providerInstanceId}</span> : null}
                  {agent.model ? <span className="font-mono">{agent.model}</span> : null}
                  {agent.threadId ? (
                    <span className="inline-flex min-w-0 items-center gap-1">
                      chat
                      <MiddleTruncate value={agent.threadId} />
                    </span>
                  ) : null}
                </span>
              ) : null}
            </div>
          ) : (
            <span className="text-muted-foreground">Nobody yet</span>
          )}
        </Property>
        <Property label="Milestone">
          <Input
            key={`${task.id}:${task.milestone ?? ""}`}
            aria-label="Version milestone"
            placeholder="0.22.0 (empty to unassign)"
            pattern="(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)"
            title="Use a version such as 0.22.0 or 1.0.0"
            defaultValue={task.milestone ?? ""}
            disabled={busy || !actions.canEdit}
            onBlur={(event) => {
              const milestone = event.target.value || null;
              if (event.target.reportValidity() && milestone !== (task.milestone ?? null))
                actions.setMilestone(task, milestone);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
          />
        </Property>
        <Property label="Effort">
          {task.effort ? task.effort : <span className="text-muted-foreground">Not set</span>}
        </Property>
        <Property label="Energy">
          {task.energy ? task.energy : <span className="text-muted-foreground">Not set</span>}
        </Property>
        <Property label="Created">
          <time dateTime={new Date(task.createdAt).toISOString()}>
            {relativeTime(task.createdAt, context.now)}
          </time>
        </Property>
        <Property label="Updated">
          <time dateTime={new Date(task.updatedAt).toISOString()}>
            {relativeTime(task.updatedAt, context.now)}
          </time>
        </Property>
        <Property label="Source">
          <Source task={task} />
        </Property>
      </dl>
      <Section title="Share with collaborators">
        <div className="flex items-start justify-between gap-3 rounded-lg border border-border p-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="flex items-center gap-1.5 font-medium text-sm">
              <UsersIcon className="size-4 text-muted-foreground" aria-hidden />
              {task.shared ? "Shared" : "Not shared"}
            </span>
            <span className="text-muted-foreground text-xs">
              {!canShare && !task.shared
                ? "Link this task to a project with a GitHub repository to share it."
                : task.shared
                  ? `Shared${task.sharedBy ? ` by ${task.sharedBy}` : ""} · visible to everyone on ${projectName}`
                  : `Publish this task so everyone on ${projectName} can see it.`}
            </span>
            {task.shared && task.sharedSync ? (
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <Badge variant={task.sharedSync === "failed" ? "error" : "warning"}>
                  {task.sharedSync === "failed" ? "Latest edit not shared" : "Share pending"}
                </Badge>
                <Button
                  variant="outline"
                  size="xs"
                  disabled={busy || !canShare}
                  onClick={() => actions.setShared(task, true)}
                >
                  {busy ? <Spinner /> : <RotateCcwIcon />}
                  Retry
                </Button>
              </div>
            ) : null}
          </div>
          <Switch
            aria-label="Share with collaborators"
            checked={task.shared === true}
            disabled={busy || (!canShare && task.shared !== true)}
            onCheckedChange={(checked) => actions.setShared(task, checked)}
          />
        </div>
      </Section>
    </Fold>
  );
}
