import { type EnvironmentId, ProjectWriteFileError } from "@t3tools/contracts";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import * as Cause from "effect/Cause";
import * as Schema from "effect/Schema";
import { useId, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { useAtomCommand } from "~/state/use-atom-command";

import { fileNameProblem } from "./fileName.logic";
import { fileBreadcrumbParent } from "./filePath";
import { getProjectFileQueryAtom, renameProjectFile } from "./projectFilesQueryState";

export type FileNameRequest =
  | { readonly kind: "new"; readonly folder: string }
  | { readonly kind: "rename"; readonly relativePath: string };

const isWriteFileError = Schema.is(ProjectWriteFileError);
const EXISTS_MESSAGE = "A file or folder with this name already exists. Use a different name.";

function failureMessage(cause: Cause.Cause<unknown>, action: string): string {
  const error = Cause.squash(cause);
  switch (isWriteFileError(error) ? error.failure : undefined) {
    case "path_exists":
      return EXISTS_MESSAGE;
    case "path_not_file":
      return "Leonidas can rename only normal files.";
    case "workspace_path_outside_root":
    case "resolved_path_outside_root":
      return "This path is not allowed. Use a path in the project.";
    default:
      return `Could not ${action} the file. Check the name and your connection, then try again.`;
  }
}

/** Asks for the name of a new file, or the new name of an existing one. */
export function FileNameDialog(props: {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly request: FileNameRequest;
  readonly onClose: () => void;
  readonly onCreated: (relativePath: string) => void;
  readonly onRenamed: (relativePath: string, newRelativePath: string) => void;
}) {
  const { environmentId, cwd, request } = props;
  const isNew = request.kind === "new";
  const folder = isNew ? request.folder : (fileBreadcrumbParent(request.relativePath) ?? "");
  const prefix = folder ? `${folder}/` : "";
  const initialValue = isNew ? prefix : request.relativePath.slice(prefix.length);
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputId = useId();
  const errorId = useId();
  const writeFile = useAtomCommand(projectEnvironment.writeFile, { reportFailure: false });
  const renameFile = useAtomCommand(projectEnvironment.renameFile, { reportFailure: false });

  const create = async (relativePath: string): Promise<string | null> => {
    // An older server ignores `createOnly`, so also ask if the path is free.
    const existing = await executeAtomQuery(
      appAtomRegistry,
      projectEnvironment.readFile({
        environmentId,
        input: { cwd, relativePath, allowMissing: true },
      }),
      { refresh: true, reportFailure: false, reportDefect: false },
    );
    if (existing._tag === "Success" && existing.value.exists !== false) return EXISTS_MESSAGE;
    if (existing._tag === "Failure") {
      const cause = Cause.squash(existing.cause);
      const failure = cause instanceof Error && "failure" in cause ? cause.failure : undefined;
      return failure === "binary_file" || failure === "path_not_file"
        ? EXISTS_MESSAGE
        : failureMessage(existing.cause, "create");
    }
    const result = await writeFile({
      environmentId,
      input: { cwd, relativePath, contents: "", createOnly: true },
    });
    if (result._tag === "Failure") return failureMessage(result.cause, "create");
    appAtomRegistry.refresh(getProjectFileQueryAtom(environmentId, cwd, relativePath));
    props.onCreated(result.value.relativePath);
    return null;
  };

  const rename = async (relativePath: string, newRelativePath: string): Promise<string | null> => {
    let message: string | null = null;
    const renamed = await renameProjectFile(
      environmentId,
      cwd,
      relativePath,
      newRelativePath,
      async () => {
        const result = await renameFile({
          environmentId,
          input: { cwd, relativePath, newRelativePath },
        });
        if (result._tag === "Failure") message = failureMessage(result.cause, "rename");
        return result._tag === "Success";
      },
    );
    if (renamed) props.onRenamed(relativePath, newRelativePath);
    return message;
  };

  const submit = async () => {
    const name = value.trim();
    const problem = fileNameProblem(name, isNew);
    if (problem) {
      setError(problem);
      return;
    }
    if (!isNew && name === initialValue) {
      props.onClose();
      return;
    }
    setBusy(true);
    const message = isNew
      ? await create(name)
      : await rename(request.relativePath, `${prefix}${name}`);
    setBusy(false);
    if (message === null) props.onClose();
    else setError(message);
  };

  return (
    <Dialog open onOpenChange={(open) => (open || busy ? undefined : props.onClose())}>
      <DialogPopup
        className="max-w-md"
        initialFocus={() => {
          const input = document.getElementById(inputId) as HTMLInputElement | null;
          // Select the name without its extension, so typing keeps the file type.
          const dot = initialValue.lastIndexOf(".");
          const end = isNew || dot <= 0 ? initialValue.length : dot;
          input?.focus();
          input?.setSelectionRange(isNew ? end : 0, end);
          return false;
        }}
      >
        <form
          className="contents"
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy) void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{isNew ? "New file" : "Rename file"}</DialogTitle>
            <DialogDescription>
              {isNew
                ? "Type a name. Put a folder and / before the name to use that folder."
                : `The file stays in ${folder || "the project folder"}.`}
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="space-y-2">
              <label htmlFor={inputId} className="text-sm font-medium">
                {isNew ? "File path" : "New name"}
              </label>
              <Input
                id={inputId}
                font="mono"
                value={value}
                disabled={busy}
                placeholder={isNew ? "notes/ideas.md" : undefined}
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                onChange={(event) => {
                  setValue(event.target.value);
                  setError(null);
                }}
              />
              {error ? (
                <p id={errorId} role="alert" className="text-xs text-destructive">
                  {error}
                </p>
              ) : null}
            </div>
          </DialogPanel>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" disabled={busy} />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={busy}>
              {isNew ? "Create file" : "Rename"}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
