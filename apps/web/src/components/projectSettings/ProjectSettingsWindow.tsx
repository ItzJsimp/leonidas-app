import { AuthOrchestrationOperateScope } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useId, useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { ensureLocalApi } from "~/localApi";
import type { SidebarProjectGroupMember, SidebarProjectSnapshot } from "~/sidebarProjectGrouping";
import { useAllEnvironmentProjectSnapshotsReady, useProjects } from "~/state/entities";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { useEnvironmentsWithScope } from "~/state/session";

import { AppRouteModal, AppRouteModalClose } from "../AppRouteModal";
import { ProjectFavicon } from "../ProjectFavicon";
import { canPickExternalProjectFavicon } from "../settings/ProjectFaviconPickerDialog";
import { ProjectIconPicker } from "../settings/ProjectIconPicker";
import { useSettingsProjectGroups } from "../settings/useSettingsProjectGroups";
import { useCloseAppModal } from "../sidebar/mainAppLocation";
import { Button } from "../ui/button";
import { DraftInput } from "../ui/draft-input";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Skeleton } from "../ui/skeleton";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  deleteProjectQuestion,
  findShownProject,
  folderChoices,
  memberKey,
} from "./projectSettings.logic";
import { StartInField } from "./StartInField";
import { useProjectCommands } from "./useProjectCommands";

const CHOOSE_FOLDER = "choose-folder";
const TOUCH = "max-sm:min-h-11 pointer-coarse:min-h-11";

function Row(props: {
  readonly label: string;
  readonly htmlFor?: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5 sm:grid-cols-[14rem_minmax(0,22.5rem)] sm:items-start">
      <label htmlFor={props.htmlFor} className="truncate text-sm sm:leading-8">
        {props.label}
      </label>
      <div className="flex min-w-0 items-center gap-2 max-sm:[&_input]:h-11">{props.children}</div>
    </div>
  );
}

function FolderSelect(props: {
  readonly id: string;
  readonly member: SidebarProjectGroupMember;
  readonly disabled: boolean;
  readonly onChange: (workspaceRoot: string) => void;
}) {
  const { member } = props;
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const projects = useProjects();
  // The project's own path comes first, so its spelling is the one kept.
  const choices = folderChoices([
    member.workspaceRoot,
    ...projects
      .filter((project) => project.environmentId === member.environmentId && !project.isScratch)
      .map((project) => project.workspaceRoot),
  ]);
  const canPick =
    window.desktopBridge !== undefined &&
    member.environmentId === primaryEnvironmentId &&
    canPickExternalProjectFavicon(member.workspaceRoot, navigator.platform);
  const choose = async (value: string | null) => {
    const next =
      value === CHOOSE_FOLDER
        ? await ensureLocalApi()
            .dialogs.pickFolder({ initialPath: member.workspaceRoot })
            .catch(() => null)
        : value;
    if (next && next !== member.workspaceRoot) props.onChange(next);
  };
  return (
    <Select
      value={member.workspaceRoot}
      disabled={props.disabled}
      onValueChange={(value) => void choose(value)}
    >
      <Tooltip>
        <TooltipTrigger render={<SelectTrigger id={props.id} className="w-full max-sm:min-h-11" />}>
          <SelectValue>
            {(value: string) => choices.find((choice) => choice.path === value)?.label}
          </SelectValue>
        </TooltipTrigger>
        <TooltipPopup>{member.workspaceRoot}</TooltipPopup>
      </Tooltip>
      <SelectPopup alignItemWithTrigger={false}>
        {choices.map((choice) => (
          <SelectItem key={choice.path} value={choice.path}>
            {choice.label}
          </SelectItem>
        ))}
        {canPick ? <SelectItem value={CHOOSE_FOLDER}>Choose another folder</SelectItem> : null}
      </SelectPopup>
    </Select>
  );
}

function DeleteProject(props: {
  readonly memberCount: number;
  readonly disabled: boolean;
  readonly onDelete: () => Promise<boolean>;
}) {
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  if (!asking) {
    return (
      <Button
        size="sm"
        variant="outline"
        className={cn("self-start", TOUCH)}
        disabled={props.disabled}
        onClick={() => setAsking(true)}
      >
        Delete project
      </Button>
    );
  }
  return (
    <div role="group" aria-label="Delete project" className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="destructive"
        className={TOUCH}
        disabled={deleting}
        onClick={async () => {
          setDeleting(true);
          if (!(await props.onDelete())) setDeleting(false);
        }}
      >
        Delete project
      </Button>
      <Button
        autoFocus
        size="sm"
        variant="outline"
        className={TOUCH}
        disabled={deleting}
        onClick={() => setAsking(false)}
      >
        Cancel
      </Button>
      <p role="alert" className="text-sm text-muted-foreground">
        {deleteProjectQuestion(props.memberCount)}
      </p>
    </div>
  );
}

function General({ group }: { readonly group: SidebarProjectSnapshot }) {
  const id = useId();
  const [iconOpen, setIconOpen] = useState(false);
  const commands = useProjectCommands();
  const members = group.memberProjects;
  const editable = useEnvironmentsWithScope(members, AuthOrchestrationOperateScope);
  const locked = !members.every((member) => editable.has(member.environmentId));
  const representative =
    members.find(
      (member) => member.id === group.id && member.environmentId === group.environmentId,
    ) ?? members[0]!;
  const on = (member: SidebarProjectGroupMember) =>
    members.length > 1 ? ` on ${member.environmentLabel ?? "this computer"}` : "";

  return (
    <>
      {locked ? (
        <p className="text-sm text-muted-foreground">This connection cannot change this project.</p>
      ) : null}
      <Row label="Name" htmlFor={`${id}-name`}>
        <Popover open={iconOpen} onOpenChange={setIconOpen}>
          <PopoverTrigger
            render={
              <Button
                size="icon"
                variant="outline"
                className="max-sm:size-11 pointer-coarse:size-11"
                aria-label="Change icon"
                disabled={locked}
              />
            }
          >
            <ProjectFavicon project={group} className="size-4" />
          </PopoverTrigger>
          <PopoverPopup align="start" padding="none" className="w-full sm:w-[26rem]">
            <ProjectIconPicker
              current={representative.projectIcon ?? null}
              projectName={group.displayName}
              onClose={() => setIconOpen(false)}
              onSelect={(projectIcon) =>
                void commands.update(
                  members,
                  { faviconPath: null, projectIcon },
                  "Could not change the project icon",
                )
              }
            />
          </PopoverPopup>
        </Popover>
        <DraftInput
          id={`${id}-name`}
          value={group.displayName}
          disabled={locked}
          onCommit={(title) => void commands.rename(members, title)}
        />
      </Row>
      {members.map((member) => (
        <div key={memberKey(member)} className="flex flex-col gap-4 sm:gap-2">
          <Row label={`Folder${on(member)}`} htmlFor={`${id}-folder-${member.id}`}>
            <FolderSelect
              id={`${id}-folder-${member.id}`}
              member={member}
              disabled={locked}
              onChange={(workspaceRoot) =>
                void commands.update(
                  [member],
                  // The child folder belongs to the old folder.
                  { workspaceRoot, shareFolder: true, startIn: null },
                  "Could not change the folder",
                )
              }
            />
          </Row>
          <Row label={`Start in${on(member)}`} htmlFor={`${id}-start-${member.id}`}>
            <StartInField
              key={member.workspaceRoot}
              id={`${id}-start-${member.id}`}
              member={member}
              disabled={locked}
              onChange={(startIn) =>
                commands.update([member], { startIn }, "Could not change where chats start")
              }
            />
          </Row>
        </div>
      ))}
      <div className="flex min-h-8 flex-col justify-center pt-4">
        <DeleteProject
          memberCount={members.length}
          disabled={locked}
          onDelete={() => commands.remove(members)}
        />
      </div>
    </>
  );
}

function LoadingRows() {
  return (
    <>
      {["Name", "Folder", "Start in"].map((label) => (
        <Row key={label} label={label}>
          <Skeleton className="h-8 w-full" />
        </Row>
      ))}
    </>
  );
}

/** One project's settings, at `/projects/<key>` over the page that opened them. */
export function ProjectSettingsWindow({ projectKey }: { readonly projectKey: string }) {
  const groups = useSettingsProjectGroups();
  const ready = useAllEnvironmentProjectSnapshotsReady();
  const navigate = useNavigate();
  const close = useCloseAppModal();
  const [shownMembers, setShownMembers] = useState<ReadonlyArray<string>>([]);
  const group = findShownProject(groups, projectKey, shownMembers);
  const members = group?.memberProjects.map(memberKey) ?? shownMembers;
  if (members.join("\n") !== shownMembers.join("\n")) setShownMembers(members);

  const nextKey = group?.projectKey;
  const deleted = group === null && shownMembers.length > 0;
  useEffect(() => {
    if (deleted) void close();
    else if (nextKey !== undefined && nextKey !== projectKey) {
      void navigate({
        to: "/projects/$projectKey",
        params: { projectKey: nextKey },
        replace: true,
      });
    }
  }, [close, deleted, navigate, nextKey, projectKey]);

  return (
    <AppRouteModal label="Project settings" size="compact">
      <header className="flex h-13 shrink-0 items-center justify-between pr-3 pl-4 sm:pl-6">
        <h2 className="font-sans! text-base font-semibold">Project settings</h2>
        <AppRouteModalClose />
      </header>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 px-4 pt-2 pb-6 sm:gap-2 sm:px-6">
          {group ? (
            <General group={group} />
          ) : ready && !deleted ? (
            <p className="text-sm text-muted-foreground">This project no longer exists.</p>
          ) : (
            <LoadingRows />
          )}
        </div>
      </ScrollArea>
    </AppRouteModal>
  );
}
