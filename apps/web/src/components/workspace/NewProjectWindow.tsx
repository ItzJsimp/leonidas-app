import {
  canCreateProjectInEnvironment,
  getNewProjectPathPreview,
} from "@t3tools/client-runtime/operations/projects";
import { FolderIcon, GitBranchIcon } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import { openCommandPalette, type AddProjectSource } from "~/commandPaletteBus";
import { Button } from "~/components/ui/button";
import { DialogFooter, DialogHeader, DialogPanel, DialogTitle } from "~/components/ui/dialog";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { Label } from "~/components/ui/label";
import { Spinner } from "~/components/ui/spinner";
import { Textarea } from "~/components/ui/textarea";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useNewProject } from "~/hooks/useNewProject";
import { useEnvironments, usePrimaryEnvironmentId } from "~/state/environments";

import {
  projectFillInPrompt,
  projectFolderPreview,
  suggestedProjectName,
} from "./aiosProject.logic";
import { useAiosProjectRoot } from "./useAiosProjectRoot";
import { useMakeAiosProject } from "./useMakeAiosProject";

/** Same limit as the server. The chat gets the full text. */
const PURPOSE_MAX = 300;

/** Where a new project goes: into the AIOS when there is one, else a plain folder with Git. */
function useNewProjectPlace() {
  const aios = useAiosProjectRoot();
  const { environments } = useEnvironments();
  const primaryId = usePrimaryEnvironmentId();
  if (aios.environmentId !== null && aios.root !== null)
    return { kind: "aios", environmentId: aios.environmentId, root: aios.root } as const;
  const able = environments.filter(
    (entry) =>
      entry.serverConfig?.newProjectsRoot !== undefined &&
      canCreateProjectInEnvironment(entry.connection.phase),
  );
  const target = able.find((entry) => entry.environmentId === primaryId) ?? able[0];
  const root = target?.serverConfig?.newProjectsRoot;
  return target && root
    ? ({ kind: "folder", environmentId: target.environmentId, root } as const)
    : null;
}

/** New project while the Project chat switch is on: say what you want, and its chat opens. */
export function NewProjectWindow(props: { readonly onDone: () => void }) {
  const id = useId();
  const place = useNewProjectPlace();
  const [goal, setGoal] = useState("");
  // Null until the user types a name; until then the name follows the text.
  const [typedName, setTypedName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { madeRoot, make } = useMakeAiosProject();
  const newProject = useNewProject();
  const name = typedName ?? suggestedProjectName(goal);
  const title = name.trim();
  const text = goal.trim();

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (place === null || busy || title === "") return;
    setBusy(true);
    setError(null);
    if (place.kind === "aios") {
      const problem = await make({
        environmentId: place.environmentId,
        root: place.root,
        title,
        purpose: text.replace(/\s+/g, " ").slice(0, PURPOSE_MAX),
        firstMessage: [text, projectFillInPrompt(title)].filter(Boolean).join("\n\n"),
      });
      setBusy(false);
      if (problem === null) props.onDone();
      else setError(problem);
      return;
    }
    // This path reports its own problems in a notice.
    const done = await newProject({
      environmentId: place.environmentId,
      name: title,
      publishTo: null,
      firstMessage: text,
    });
    setBusy(false);
    if (done) props.onDone();
  };
  const startFrom = (source: AddProjectSource) => {
    props.onDone();
    openCommandPalette({ open: "add-project", source, firstMessage: text });
  };
  const savedIn =
    place === null
      ? null
      : (madeRoot ??
        (place.kind === "aios"
          ? projectFolderPreview(place.root, title)
          : title === ""
            ? place.root
            : getNewProjectPathPreview(place.root, title)));

  return (
    <form className="contents" onSubmit={onSubmit}>
      <DialogHeader>
        <DialogTitle>New project</DialogTitle>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-4">
          <Label className="flex flex-col items-stretch" htmlFor={`${id}-goal`}>
            What do you want to make?
            <Textarea
              id={`${id}-goal`}
              autoFocus
              value={goal}
              disabled={busy}
              onChange={(event) => setGoal(event.currentTarget.value)}
            />
          </Label>
          {savedIn === null ? null : (
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-name`}>Name</Label>
              <InputGroup>
                <InputGroupInput
                  id={`${id}-name`}
                  value={name}
                  maxLength={80}
                  disabled={busy || madeRoot !== null}
                  onChange={(event) => setTypedName(event.currentTarget.value)}
                />
                <InputGroupAddon align="inline-end">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          aria-label={`Saved in ${savedIn}`}
                        />
                      }
                    >
                      <FolderIcon aria-hidden />
                    </TooltipTrigger>
                    <TooltipPopup side="top">
                      Saved in <code className="break-all">{savedIn}</code>
                    </TooltipPopup>
                  </Tooltip>
                </InputGroupAddon>
              </InputGroup>
            </div>
          )}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      </DialogPanel>
      <DialogFooter>
        <div className="flex gap-2 sm:mr-auto max-sm:*:flex-1">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => startFrom("folder")}
          >
            <FolderIcon aria-hidden />
            Open a folder
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => startFrom("git-link")}
          >
            <GitBranchIcon aria-hidden />
            Use a Git link
          </Button>
        </div>
        {place === null ? null : (
          <Button type="submit" disabled={busy || title === ""}>
            {busy ? <Spinner /> : null}
            Create project
          </Button>
        )}
      </DialogFooter>
    </form>
  );
}
