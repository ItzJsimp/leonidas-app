import type {
  EnvironmentId,
  InstructionFileKind,
  ProjectId,
  ProviderInstanceId,
} from "@t3tools/contracts";
import { ChevronRightIcon, FileTextIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { projectEnvironment } from "~/state/projects";
import { useEnvironmentQuery } from "~/state/query";
import { useAtomCommand } from "~/state/use-atom-command";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import {
  THREAD_DETAILS_PANEL_CHEVRON_CLASS,
  THREAD_DETAILS_PANEL_ICON_CLASS,
  THREAD_DETAILS_PANEL_LABEL_CLASS,
  THREAD_DETAILS_PANEL_ROW_CLASS,
} from "./threadDetailsPanelStyles";

const HINT: Record<InstructionFileKind, string> = {
  shared: "Shared with teammates once committed.",
  local: "Only on this computer, not committed.",
  personal: "Applies to every project on this account.",
};

/** Which kinds the provider has: Claude has all three, Codex has no local file. */
function kindsFor(driver: string) {
  return {
    local: driver === "claudeAgent",
    personal: driver === "claudeAgent" || driver === "codex",
  };
}

/** Row that opens the instruction files of the thread's provider for editing. */
export function ProjectInstructionsRow(props: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  projectName: string;
  /** Provider instance of the thread, so the personal file follows its config folder. */
  providerInstanceId: ProviderInstanceId;
  /** Driver of that instance, such as `claudeAgent` or `codex`. */
  driver: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        className={THREAD_DETAILS_PANEL_ROW_CLASS}
        onClick={() => setOpen(true)}
      >
        <FileTextIcon className={THREAD_DETAILS_PANEL_ICON_CLASS} />
        <span className={`${THREAD_DETAILS_PANEL_LABEL_CLASS} truncate`}>Instructions</span>
        <ChevronRightIcon className={`${THREAD_DETAILS_PANEL_CHEVRON_CLASS} ms-auto`} />
      </Button>
      {open ? <InstructionsDialog {...props} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function InstructionsDialog(props: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  projectName: string;
  providerInstanceId: ProviderInstanceId;
  driver: string;
  onClose: () => void;
}) {
  const { environmentId, projectId, driver } = props;
  const has = kindsFor(driver);
  const [kind, setKind] = useState<InstructionFileKind>("shared");
  // Only edited kinds are here; Done writes these and nothing else.
  const [drafts, setDrafts] = useState<Partial<Record<InstructionFileKind, string>>>({});
  const [saving, setSaving] = useState(false);
  const write = useAtomCommand(projectEnvironment.writeInstructionFile, { reportFailure: false });
  const file = useEnvironmentQuery(
    projectEnvironment.instructionFile({
      environmentId,
      input: {
        projectId,
        providerInstanceId: props.providerInstanceId,
        kind,
      },
    }),
  );
  const { refresh } = file;
  useEffect(() => {
    refresh();
  }, [refresh]);

  const loaded = file.data !== undefined && file.data !== null;
  const text = drafts[kind] ?? file.data?.contents ?? "";

  const done = async () => {
    setSaving(true);
    for (const [draftKind, contents] of Object.entries(drafts) as Array<
      [InstructionFileKind, string]
    >) {
      const result = await write({
        environmentId,
        input: {
          projectId,
          providerInstanceId: props.providerInstanceId,
          kind: draftKind,
          contents,
        },
      });
      if (result._tag !== "Success") {
        setSaving(false);
        toastManager.add({
          type: "error",
          title: "Instructions not saved",
          description: "Check that you can write to the folder, then press Done again.",
        });
        return;
      }
    }
    props.onClose();
  };

  return (
    <Dialog open onOpenChange={(next) => (next ? undefined : props.onClose())}>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {kind === "personal"
              ? "Personal instructions"
              : `Instructions for ${props.projectName}`}
          </DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-3 text-sm">
            {has.local && kind !== "personal" ? (
              <ToggleGroup
                aria-label="Who the instructions are for"
                className="w-fit"
                value={[kind]}
                onValueChange={(next) => {
                  const value = next[0];
                  if (value === "shared" || value === "local") setKind(value);
                }}
              >
                <Toggle value="shared">Everyone on this project</Toggle>
                <Toggle value="local">Only me</Toggle>
              </ToggleGroup>
            ) : null}
            <p className="text-muted-foreground text-xs">{HINT[kind]}</p>
            <Textarea
              aria-label="Instructions text"
              className="min-h-64 font-mono text-xs"
              disabled={!loaded}
              spellCheck={false}
              value={text}
              onChange={(event) => setDrafts({ ...drafts, [kind]: event.target.value })}
            />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground text-xs">
              <span className="font-mono">{file.data?.fileName ?? ""}</span>
              {has.personal ? (
                <Button
                  variant="link"
                  size="xs"
                  onClick={() => setKind(kind === "personal" ? "shared" : "personal")}
                >
                  {kind === "personal" ? "Project instructions >" : "Personal instructions >"}
                </Button>
              ) : null}
            </div>
            {file.error ? (
              <p className="text-destructive-foreground text-xs">
                Cannot open this file: {file.error}
              </p>
            ) : null}
            {file.data && file.data.alsoLoads.length > 0 ? (
              <p className="text-muted-foreground text-xs">
                Also loads: {file.data.alsoLoads.join(", ")}
              </p>
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button disabled={saving} onClick={done}>
            Done
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
