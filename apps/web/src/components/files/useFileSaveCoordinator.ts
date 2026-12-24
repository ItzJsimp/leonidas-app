import {
  AuthFilesystemWriteScope,
  type EnvironmentId,
  ProjectWriteFileError,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Schema from "effect/Schema";
import { AsyncResult } from "effect/reactivity";
import { createRef, useEffect, useState } from "react";

import { projectEnvironment } from "~/state/projects";
import { readEnvironmentScope, useEnvironmentScope } from "~/state/session";
import { useAtomCommand } from "~/state/use-atom-command";

import { FileSaveCoordinator } from "./fileSaveCoordinator";
import {
  confirmProjectFileQueryData,
  forgetProjectFileRename,
  getProjectFileRename,
  getProjectFileDraftBase,
  getUnsavedProjectFileQueryData,
  hasProjectFileConflict,
  markProjectFileConflict,
  setProjectFileSaveFailed,
} from "./projectFilesQueryState";

const FILE_SAVE_DEBOUNCE_MS = 500;
const isWriteFileError = Schema.is(ProjectWriteFileError);

interface FileSaveOptions {
  environmentId: EnvironmentId;
  cwd: string;
  relativePath: string;
  onPendingChange: (relativePath: string, pending: boolean) => void;
}

export function useFileSaveCoordinator({
  environmentId,
  cwd,
  relativePath,
  onPendingChange,
}: FileSaveOptions): Pick<FileSaveCoordinator, "change" | "discard" | "flush"> {
  const canWriteFiles = useEnvironmentScope(environmentId, AuthFilesystemWriteScope);
  const writeFile = useProjectFileWriter();
  // A session owns the pending debounce, so it must outlive rerenders and be
  // replaced only when what it writes to changes.
  const inputs = { environmentId, cwd, relativePath, onPendingChange, writeFile };
  const [current, setCurrent] = useState(() => ({
    inputs,
    session: createFileSaveSession(inputs),
  }));
  if (
    current.inputs.environmentId !== environmentId ||
    current.inputs.cwd !== cwd ||
    current.inputs.relativePath !== relativePath ||
    current.inputs.onPendingChange !== onPendingChange ||
    current.inputs.writeFile !== writeFile
  ) {
    setCurrent({ inputs, session: createFileSaveSession(inputs) });
  }
  const session = current.session;

  // StrictMode replays effect setup. Retired file sessions stay inert, while the
  // replay gets a fresh coordinator instead of reusing a disposed one.
  useEffect(session.setup, [session]);
  useEffect(() => {
    if (!canWriteFiles) return;
    let cancelled = false;
    // Replay must retire the first session before recovery queues a draft to flush.
    queueMicrotask(() => {
      if (cancelled) return;
      const unsaved = getUnsavedProjectFileQueryData(environmentId, cwd, relativePath);
      if (unsaved) session.change(unsaved.contents);
    });
    return () => {
      cancelled = true;
    };
  }, [canWriteFiles, cwd, environmentId, relativePath, session]);
  return session;
}

function useProjectFileWriter() {
  return useAtomCommand(projectEnvironment.writeFile);
}

function createFileSaveSession({
  environmentId,
  cwd,
  relativePath,
  onPendingChange,
  writeFile,
}: FileSaveOptions & {
  writeFile: ReturnType<typeof useProjectFileWriter>;
}) {
  const coordinatorRef = createRef<FileSaveCoordinator>();
  return {
    change: (contents: string) => coordinatorRef.current?.change(contents),
    discard: () => coordinatorRef.current?.discard(),
    flush: () => coordinatorRef.current?.flush(),
    setup: () => {
      forgetProjectFileRename(environmentId, cwd, relativePath);
      const coordinator = new FileSaveCoordinator({
        debounceMs: FILE_SAVE_DEBOUNCE_MS,
        canPersist: () =>
          readEnvironmentScope(environmentId, AuthFilesystemWriteScope) &&
          !hasProjectFileConflict(environmentId, cwd, relativePath),
        onPendingChange: (pending) => onPendingChange(relativePath, pending),
        onFailedChange: (failed) =>
          setProjectFileSaveFailed(environmentId, cwd, relativePath, failed),
        persist: async (nextContents) => {
          const rename = getProjectFileRename(environmentId, cwd, relativePath);
          // The draft moved with the file. A write here would bring the old name back.
          if (rename && (await rename)) return AsyncResult.success({ relativePath });
          const base = getProjectFileDraftBase(environmentId, cwd, relativePath);
          const result = await writeFile({
            environmentId,
            input: {
              cwd,
              relativePath,
              contents: nextContents,
              ...(base === undefined ? {} : { expectedContents: base }),
            },
          });
          if (result._tag === "Failure") {
            const error = Cause.squash(result.cause);
            if (isWriteFileError(error) && error.failure === "file_changed") {
              markProjectFileConflict(environmentId, cwd, relativePath);
            }
          }
          return result;
        },
        onConfirmed: (confirmedContents) =>
          confirmProjectFileQueryData(environmentId, cwd, relativePath, confirmedContents),
      });
      coordinatorRef.current = coordinator;
      return () => {
        coordinatorRef.current = null;
        coordinator.dispose();
      };
    },
  };
}
