import type { ServerProviderSkill } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronsRightIcon,
  EllipsisIcon,
  Maximize2Icon,
  StarIcon,
  XIcon,
} from "lucide-react";
import { lazy, Suspense, useState } from "react";

import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { toastManager } from "~/components/ui/toast";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { withoutFrontmatter } from "~/components/aiosFile/aiosFile.logic";
import { useOpenInPreferredEditor } from "~/editorPreferences";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { cn } from "~/lib/utils";
import { userErrorToastFields } from "~/lib/userErrorToast";
import { primaryServerAvailableEditorsAtom } from "~/state/server";
import { HIDDEN_COLUMN_INSET_CLASS } from "~/workspaceTitlebar";

import { WindowLoading } from "../../twoState/RailWindow";
import { JobIcon } from "./JobIcon";
import {
  approxTokens,
  flowLabel,
  jobLabel,
  missingReason,
  previewText,
  skillRoot,
  sourceLabel,
} from "./skillHome";
import { useSkillDetail, useSkillUpdates } from "./skillQueries";
import { useKeptSkillUpdates } from "./keptSkillUpdates";
import { SkillUpdateBanner } from "./SkillUpdateBanner";
import { projectEnvironment } from "~/state/projects";
import { useAtomCommand } from "~/state/use-atom-command";

const ChatMarkdown = lazy(() => import("~/components/ChatMarkdown"));

const TOUCH = "max-sm:min-h-11 max-sm:min-w-11";

function Property({
  label,
  children,
}: {
  readonly label: string;
  readonly children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr] items-baseline gap-3 py-1.5 text-sm sm:grid-cols-[7rem_1fr]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/**
 * One skill: toolbar, properties and the SKILL.md body. `peek` shows it in a side sheet, `page`
 * fills the Library; `onClose` closes the peek or leaves the page.
 */
export function SkillPage(props: {
  readonly skill: ServerProviderSkill;
  readonly mode: "peek" | "page";
  readonly starred: boolean;
  readonly missing: ReadonlyArray<string> | undefined;
  readonly onToggleStar: () => void;
  readonly onUse: () => void;
  readonly onExpand?: () => void;
  readonly onClose: () => void;
}) {
  const { skill, mode, missing } = props;
  const { environmentId, active } = useActiveAiosWorkspace();
  const root = skillRoot(skill, active?.root ?? null);
  const detail = useSkillDetail(environmentId, root, skill);
  const [full, setFull] = useState(false);
  const { refresh: refreshUpdates } = useSkillUpdates(environmentId, root);
  const { kept, keepMine } = useKeptSkillUpdates();
  const takeCoreSkill = useAtomCommand(projectEnvironment.takeCoreSkill, { reportFailure: false });
  const [taking, setTaking] = useState(false);
  const editors = useAtomValue(primaryServerAvailableEditorsAtom);
  const openInEditor = useOpenInPreferredEditor(environmentId, editors);
  const { copyToClipboard } = useCopyToClipboard<void>({
    target: "the file path",
    onCopy: () => toastManager.add({ type: "success", title: "File path copied" }),
  });

  const data = detail.data;
  const body = data?.text ? withoutFrontmatter(data.text).trim() : null;
  const preview = body ? previewText(body) : null;
  const shown = full || !preview?.cut ? body : (preview?.text ?? null);
  const reason = missingReason(missing);
  const flow = flowLabel(skill);
  const source = sourceLabel(skill.source ?? undefined) ?? data?.library?.credit ?? null;
  const license = data?.library?.license;
  const pack = data?.library?.pack;
  const job = jobLabel(skill);

  const core = data?.core ?? null;
  const showUpdate = core !== null && kept[skill.name] !== core.hash;
  const takeNew = async () => {
    if (!environmentId) return;
    setTaking(true);
    const result = await takeCoreSkill({
      environmentId,
      input: { skill: { name: skill.name, path: skill.path } },
    });
    setTaking(false);
    if (result._tag === "Success") {
      toastManager.add({
        type: "success",
        title: `${skill.name} updated`,
        description: "Your copy was saved first.",
      });
      detail.refresh();
      refreshUpdates();
      return;
    }
    toastManager.add({
      type: "error",
      title: `Could not update ${skill.name}`,
      ...userErrorToastFields(squashAtomCommandFailure(result)),
    });
  };

  const edit = async () => {
    const result = await openInEditor(skill.path);
    if (result._tag === "Success") return;
    toastManager.add({
      type: "error",
      title: `Could not open ${skill.name}`,
      ...userErrorToastFields(squashAtomCommandFailure(result)),
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className={cn(
          "flex shrink-0 items-center gap-1 border-b border-border px-3 py-2 max-[727px]:pl-14",
          mode === "page" && HIDDEN_COLUMN_INSET_CLASS,
        )}
      >
        {mode === "peek" ? (
          <>
            <Button
              size="icon"
              variant="ghost-muted"
              className={TOUCH}
              aria-label="Close"
              onClick={props.onClose}
            >
              <ArrowLeftIcon aria-hidden className="sm:hidden" />
              <ChevronsRightIcon aria-hidden className="max-sm:hidden" />
            </Button>
            <Button
              size="icon"
              variant="ghost-muted"
              className="max-sm:hidden"
              aria-label="Open as a full page"
              onClick={props.onExpand}
            >
              <Maximize2Icon aria-hidden />
            </Button>
          </>
        ) : (
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-sm">
            <Button size="sm" variant="ghost-muted" className={TOUCH} onClick={props.onClose}>
              <ArrowLeftIcon aria-hidden />
              Skills
            </Button>
            <span aria-hidden className="text-muted-foreground max-sm:hidden">
              /
            </span>
            <span className="text-muted-foreground max-sm:hidden">{job}</span>
            <span aria-hidden className="text-muted-foreground max-sm:hidden">
              /
            </span>
            <span className="truncate font-medium max-sm:hidden">{skill.name}</span>
          </nav>
        )}
        <div className="ms-auto flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost-muted"
            className={TOUCH}
            aria-label={props.starred ? "Unstar" : "Star"}
            aria-pressed={props.starred}
            onClick={props.onToggleStar}
          >
            <StarIcon aria-hidden className={props.starred ? "fill-current" : undefined} />
          </Button>
          <Button size="sm" variant="outline" className={TOUCH} onClick={() => void edit()}>
            Edit
          </Button>
          <Button size="sm" className={TOUCH} disabled={reason !== null} onClick={props.onUse}>
            Use in chat
          </Button>
          <Menu>
            <MenuTrigger
              render={
                <Button
                  size="icon"
                  variant="ghost-muted"
                  className={TOUCH}
                  aria-label="More actions"
                />
              }
            >
              <EllipsisIcon aria-hidden />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={() => copyToClipboard(skill.path, undefined)}>
                Copy file path
              </MenuItem>
            </MenuPopup>
          </Menu>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6 max-sm:px-4">
        <JobIcon job={skill.job} className="size-12" />
        <h1 className="mt-4 text-3xl font-semibold tracking-tight max-sm:text-2xl">
          {skill.displayName?.trim() || skill.name}
        </h1>
        {reason ? (
          <p role="status" className="mt-2 text-sm text-warning-foreground">
            {reason}. Add it to your AIOS folder to use this skill.
          </p>
        ) : null}
        {showUpdate && data?.text ? (
          <SkillUpdateBanner
            kind={core.kind}
            mine={data.text}
            core={core.text}
            busy={taking}
            onTakeNew={() => void takeNew()}
            onKeepMine={() => keepMine(skill.name, core.hash)}
          />
        ) : null}
        <dl className="mt-4">
          <Property label="Job">
            <Badge variant="secondary">{job}</Badge>
          </Property>
          {flow ? <Property label="Flow">{flow}</Property> : null}
          {pack ? (
            <Property label="Pack">
              <Badge variant="secondary">{pack.charAt(0).toUpperCase() + pack.slice(1)}</Badge>
            </Property>
          ) : null}
          {source || license ? (
            <Property label="Source">
              {source}
              {license ? <span className="text-muted-foreground"> · {license}</span> : null}
            </Property>
          ) : null}
          {data?.text ? (
            <Property label="Size">
              About {approxTokens(data.text).toLocaleString()} tokens
              <span className="text-muted-foreground"> when loaded</span>
            </Property>
          ) : null}
          {data && data.needs.length > 0 ? (
            <Property label="Needs">
              <ul className="flex flex-col gap-1">
                {data.needs.map((need) => (
                  <li key={need.path} className="flex items-center gap-2 break-all">
                    {need.found ? (
                      <CheckIcon aria-label="Found" className="size-4 shrink-0 text-state-text" />
                    ) : (
                      <XIcon
                        aria-label="Missing"
                        className="size-4 shrink-0 text-warning-foreground"
                      />
                    )}
                    {need.path}
                  </li>
                ))}
              </ul>
            </Property>
          ) : null}
        </dl>
        <hr className="my-5 border-border" />
        {shown !== null ? (
          <Suspense fallback={<WindowLoading label="Showing the instructions" />}>
            <ChatMarkdown
              text={shown}
              cwd={root ?? undefined}
              environmentId={environmentId ?? undefined}
              className="text-sm"
            />
            {preview?.cut ? (
              <Button
                size="sm"
                variant="outline"
                className={`mt-3 ${TOUCH}`}
                aria-expanded={full}
                onClick={() => setFull((value) => !value)}
              >
                {full ? "Show less" : "Full instructions"}
              </Button>
            ) : null}
          </Suspense>
        ) : detail.isPending ? (
          <WindowLoading label="Reading the instructions" />
        ) : (
          <p className="text-sm text-muted-foreground">
            {skill.description ?? "The instructions did not load."}
          </p>
        )}
      </div>
    </div>
  );
}
