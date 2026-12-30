import { useAtomRefresh, useAtomValue } from "@effect/atom-react";
import {
  type EnvironmentId,
  type ProjectListEntriesResult,
  ProjectReadFileError,
  type ProjectReadFileResult,
  T3_PROJECT_FILE_NAME,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { AsyncResult, Atom } from "effect/reactivity";

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useFilesystemReadAccess } from "~/state/filesystem";
import { projectEnvironment } from "~/state/projects";
import { useProjectPathSearch } from "~/state/queries";
import type { OptimisticProjectFile } from "@t3tools/client-runtime/state/projects";
import { executeAtomQuery } from "@t3tools/client-runtime/state/runtime";
import { useEffect } from "react";

const EMPTY_PROJECT_FILE_PATH = "";
const EMPTY_PROJECT_ENTRIES_QUERY_ATOM = Atom.make(
  AsyncResult.initial<ProjectListEntriesResult, never>(false),
);
const EMPTY_PROJECT_FILE_QUERY_ATOM = Atom.make(
  AsyncResult.initial<ProjectReadFileResult, never>(false),
).pipe(Atom.withLabel("project-file-query:empty"));
export function optimisticFileAtom(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
) {
  return projectEnvironment.optimisticFile({ environmentId, cwd, relativePath });
}

// Dirty contents must survive a closed preview, including failed or unauthorized saves.
const unsavedFileMounts = new Map<ReturnType<typeof optimisticFileAtom>, () => void>();

function warnBeforeUnsavedClose(event: BeforeUnloadEvent): void {
  event.preventDefault();
}

function retainUnsavedFile(atom: ReturnType<typeof optimisticFileAtom>): void {
  if (unsavedFileMounts.has(atom)) return;
  unsavedFileMounts.set(atom, appAtomRegistry.mount(atom));
  // Listens only while text is unsaved, so a normal close never asks.
  globalThis.addEventListener?.("beforeunload", warnBeforeUnsavedClose);
}

function releaseUnsavedFile(atom: ReturnType<typeof optimisticFileAtom>): void {
  const unmount = unsavedFileMounts.get(atom);
  unsavedFileMounts.delete(atom);
  if (unsavedFileMounts.size === 0) {
    globalThis.removeEventListener?.("beforeunload", warnBeforeUnsavedClose);
  }
  unmount?.();
}

interface ProjectQueryState<A> {
  readonly data: A | null;
  readonly error: string | null;
  readonly isPending: boolean;
  readonly refresh: () => void;
}

interface ProjectFileQueryState extends ProjectQueryState<ProjectReadFileResult> {
  readonly readError: ProjectReadFileError | null;
  readonly isNotFile: boolean;
  readonly isFile: boolean;
}

function getProjectEntriesQueryAtom(
  environmentId: EnvironmentId,
  cwd: string,
  directoryPath?: string,
) {
  return projectEnvironment.listEntries({
    environmentId,
    input: { cwd, ...(directoryPath !== undefined ? { directoryPath } : {}) },
  });
}

export function getProjectFileQueryAtom(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string | null,
) {
  return projectEnvironment.readFile({
    environmentId,
    input: {
      cwd,
      relativePath: relativePath ?? EMPTY_PROJECT_FILE_PATH,
      ...(relativePath === T3_PROJECT_FILE_NAME ? { allowMissing: true } : {}),
    },
  });
}

function readContents(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): string | undefined {
  const result = appAtomRegistry.get(getProjectFileQueryAtom(environmentId, cwd, relativePath));
  const data = Option.getOrUndefined(AsyncResult.value(result));
  return data?.exists === false ? undefined : data?.contents;
}

export function setProjectFileQueryData(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
  contents: string,
): void {
  const atom = optimisticFileAtom(environmentId, cwd, relativePath);
  const previous = appAtomRegistry.get(atom);
  retainUnsavedFile(atom);
  appAtomRegistry.set(atom, {
    confirmedAgainst: undefined,
    base:
      previous === null
        ? readContents(environmentId, cwd, relativePath)
        : previous.confirmedAgainst === undefined
          ? previous.base
          : previous.data.contents,
    conflict: previous?.conflict === true,
    data: {
      relativePath,
      contents,
      byteLength: new TextEncoder().encode(contents).byteLength,
      truncated: false,
    },
  });
}

export function getOptimisticProjectFileQueryData(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): ProjectReadFileResult | null {
  return appAtomRegistry.get(optimisticFileAtom(environmentId, cwd, relativePath))?.data ?? null;
}

export function getProjectFileContents(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): string | undefined {
  const optimistic = getOptimisticProjectFileQueryData(environmentId, cwd, relativePath);
  if (optimistic) return optimistic.contents;
  return readContents(environmentId, cwd, relativePath);
}

/** The text on disk the unsaved draft started from, so a save can detect another writer. */
export function getProjectFileDraftBase(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): string | undefined {
  return appAtomRegistry.get(optimisticFileAtom(environmentId, cwd, relativePath))?.base;
}

export function hasProjectFileConflict(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): boolean {
  return (
    appAtomRegistry.get(optimisticFileAtom(environmentId, cwd, relativePath))?.conflict === true
  );
}

export function useProjectFileConflict(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): boolean {
  return useAtomValue(optimisticFileAtom(environmentId, cwd, relativePath))?.conflict === true;
}

export function markProjectFileConflict(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): void {
  const atom = optimisticFileAtom(environmentId, cwd, relativePath);
  const draft = appAtomRegistry.get(atom);
  if (draft) appAtomRegistry.set(atom, { ...draft, conflict: true });
}

export function setProjectFileSaveFailed(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
  saveFailed: boolean,
): void {
  const atom = optimisticFileAtom(environmentId, cwd, relativePath);
  const draft = appAtomRegistry.get(atom);
  if (!draft || draft.confirmedAgainst !== undefined) return;
  if ((draft.saveFailed === true) !== saveFailed)
    appAtomRegistry.set(atom, { ...draft, saveFailed });
}

export type ProjectFileSaveStatus = "saved" | "saving" | "failed" | "conflict";

export function getProjectFileSaveStatus(
  draft: OptimisticProjectFile | null,
): ProjectFileSaveStatus {
  if (!draft || draft.confirmedAgainst !== undefined) return "saved";
  if (draft.conflict) return "conflict";
  return draft.saveFailed ? "failed" : "saving";
}

export function useProjectFileSaveStatus(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): ProjectFileSaveStatus {
  return getProjectFileSaveStatus(
    useAtomValue(optimisticFileAtom(environmentId, cwd, relativePath)),
  );
}

// Renames by old path. An editor still open on the old path must not save there again.
const fileRenames = new Map<string, Promise<boolean>>();
const fileRenameKey = (environmentId: EnvironmentId, cwd: string, relativePath: string) =>
  JSON.stringify([environmentId, cwd, relativePath]);

/** Resolves to true when the file left this path. Undefined when nobody renamed it. */
export function getProjectFileRename(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): Promise<boolean> | undefined {
  return fileRenames.get(fileRenameKey(environmentId, cwd, relativePath));
}

/** A newly opened editor means a file has this path again. */
export function forgetProjectFileRename(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): void {
  const key = fileRenameKey(environmentId, cwd, relativePath);
  const rename = fileRenames.get(key);
  void rename?.then(() => {
    if (fileRenames.get(key) === rename) fileRenames.delete(key);
  });
}

/** Runs the server rename, then moves unsaved text to the new path. */
export async function renameProjectFile(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
  newRelativePath: string,
  renameOnServer: () => Promise<boolean>,
): Promise<boolean> {
  const key = fileRenameKey(environmentId, cwd, relativePath);
  const rename = renameOnServer().then((renamed) => {
    if (!renamed) {
      fileRenames.delete(key);
      return false;
    }
    const draft = appAtomRegistry.get(optimisticFileAtom(environmentId, cwd, relativePath));
    if (draft && draft.confirmedAgainst === undefined) {
      const atom = optimisticFileAtom(environmentId, cwd, newRelativePath);
      retainUnsavedFile(atom);
      appAtomRegistry.set(atom, {
        ...draft,
        saveFailed: false,
        data: { ...draft.data, relativePath: newRelativePath },
      });
    }
    clearProjectFileQueryData(environmentId, cwd, relativePath);
    for (const path of [relativePath, newRelativePath]) {
      appAtomRegistry.refresh(getProjectFileQueryAtom(environmentId, cwd, path));
    }
    return true;
  });
  fileRenames.set(key, rename);
  return rename;
}

/** The user chose their own text, so the next save replaces the disk without a check. */
export function keepProjectFileDraft(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): string | null {
  const atom = optimisticFileAtom(environmentId, cwd, relativePath);
  const draft = appAtomRegistry.get(atom);
  if (!draft) return null;
  appAtomRegistry.set(atom, { ...draft, base: undefined, conflict: false, saveFailed: false });
  return draft.data.contents;
}

/** Drops the draft and reads the file again. */
export function discardProjectFileDraft(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): void {
  clearProjectFileQueryData(environmentId, cwd, relativePath);
  appAtomRegistry.refresh(getProjectFileQueryAtom(environmentId, cwd, relativePath));
}

export function getUnsavedProjectFileQueryData(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): ProjectReadFileResult | null {
  const optimistic = appAtomRegistry.get(optimisticFileAtom(environmentId, cwd, relativePath));
  return optimistic?.confirmedAgainst === undefined ? (optimistic?.data ?? null) : null;
}

export function confirmProjectFileQueryData(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
  contents: string,
): boolean {
  const atom = optimisticFileAtom(environmentId, cwd, relativePath);
  const optimisticFile = appAtomRegistry.get(atom);
  if (optimisticFile?.data.contents !== contents) {
    // An older save landed, so the newer draft now starts from that text.
    if (optimisticFile?.confirmedAgainst === undefined && optimisticFile) {
      appAtomRegistry.set(atom, { ...optimisticFile, base: contents });
    }
    return false;
  }

  const queryAtom = getProjectFileQueryAtom(environmentId, cwd, relativePath);
  const confirmed = {
    ...optimisticFile,
    confirmedAgainst: appAtomRegistry.get(queryAtom),
  };
  appAtomRegistry.set(atom, confirmed);
  releaseUnsavedFile(atom);
  appAtomRegistry.refresh(queryAtom);
  void executeAtomQuery(appAtomRegistry, queryAtom, {
    reportDefect: false,
    reportFailure: false,
  }).then((result) => {
    if (result._tag === "Success" && appAtomRegistry.get(atom) === confirmed) {
      appAtomRegistry.set(atom, null);
    }
  });
  return true;
}

/** Saved text stays on screen when the read after the save fails. The next good read replaces it. */
export function dropConfirmedFileAfterRead(
  atom: ReturnType<typeof optimisticFileAtom>,
  read: AsyncResult.AsyncResult<ProjectReadFileResult, unknown>,
): void {
  const confirmedAgainst = appAtomRegistry.get(atom)?.confirmedAgainst;
  if (confirmedAgainst === undefined || confirmedAgainst === read) return;
  if (read._tag === "Success" && !read.waiting) appAtomRegistry.set(atom, null);
}

export function resolveProjectFileQueryData(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string | null,
  data: ProjectReadFileResult | null,
): ProjectReadFileResult | null {
  if (relativePath === null) return data;
  return appAtomRegistry.get(optimisticFileAtom(environmentId, cwd, relativePath))?.data ?? data;
}

export function clearProjectFileQueryData(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string,
): void {
  const atom = optimisticFileAtom(environmentId, cwd, relativePath);
  appAtomRegistry.set(atom, null);
  releaseUnsavedFile(atom);
}

function failureCause<A>(result: AsyncResult.AsyncResult<A, unknown>): unknown {
  return result._tag === "Failure" ? Cause.squash(result.cause) : null;
}

function errorMessage(cause: unknown): string | null {
  if (cause === null) return null;
  return cause instanceof Error ? cause.message : "Could not read the project files. Try again.";
}

const isProjectReadFileError = Schema.is(ProjectReadFileError);

export function useProjectEntriesQuery(
  environmentId: EnvironmentId,
  cwd: string,
  directoryPath?: string,
): ProjectQueryState<ProjectListEntriesResult> {
  const fileAccess = useFilesystemReadAccess(environmentId);
  const { canReadFiles } = fileAccess;
  const atom = canReadFiles
    ? getProjectEntriesQueryAtom(environmentId, cwd, directoryPath)
    : EMPTY_PROJECT_ENTRIES_QUERY_ATOM;
  const result = useAtomValue(atom);
  const refreshAtom = useAtomRefresh(atom);
  const refresh = () => refreshAtom();
  return {
    data: Option.getOrNull(AsyncResult.value(result)),
    error: fileAccess.isPending
      ? null
      : canReadFiles
        ? errorMessage(failureCause(result))
        : (fileAccess.error ??
          "This connection cannot read files. Connect to a different computer."),
    isPending: fileAccess.isPending || result.waiting,
    refresh,
  };
}

/**
 * An empty query is a valid request — the index answers it with
 * frecency-ordered files, so the picker's initial view is recent files without
 * transferring the full workspace listing.
 */
export function useProjectFilePickerQuery(
  environmentId: EnvironmentId,
  cwd: string,
  query: string,
  limit: number,
  options?: { readonly imageOnly?: boolean },
) {
  const search = useProjectPathSearch(
    {
      environmentId,
      cwd,
      query,
      kind: "file",
      ...(options?.imageOnly ? { imageOnly: true } : {}),
    },
    limit,
    { allowEmptyQuery: true },
  );

  return {
    entries: search.isPending ? [] : search.entries,
    error: search.error,
    isPending: search.isPending,
    matchedQuery: search.searchedQuery,
  };
}

export function useProjectFileQuery(
  environmentId: EnvironmentId,
  cwd: string,
  relativePath: string | null,
  enabled = true,
): ProjectFileQueryState {
  // A media path is not skipped here: a folder named `assets.png` is only
  // knowable as a folder from the read failure.
  const fileAccess = useFilesystemReadAccess(environmentId);
  const { canReadFiles } = fileAccess;
  const isQueryEnabled = enabled;
  const atom =
    enabled && canReadFiles
      ? getProjectFileQueryAtom(environmentId, cwd, relativePath)
      : EMPTY_PROJECT_FILE_QUERY_ATOM;
  const result = useAtomValue(atom);
  const refreshAtom = useAtomRefresh(atom);
  const refresh = () => refreshAtom();
  const readData = Option.getOrNull(AsyncResult.value(result));
  const isMissing = readData?.exists === false;
  const optimisticAtom = optimisticFileAtom(
    environmentId,
    cwd,
    relativePath ?? EMPTY_PROJECT_FILE_PATH,
  );
  const optimisticResult = useAtomValue(optimisticAtom);
  useEffect(() => dropConfirmedFileAfterRead(optimisticAtom, result), [optimisticAtom, result]);
  const optimisticFile = relativePath === null ? null : optimisticResult;
  const cause = failureCause(result);
  const readError = isProjectReadFileError(cause) ? cause : null;
  const data = canReadFiles ? (optimisticFile?.data ?? (isMissing ? null : readData)) : null;
  const isNotFile = readError?.failure === "path_not_file";

  return {
    data,
    error:
      !isQueryEnabled || fileAccess.isPending
        ? null
        : canReadFiles
          ? isMissing && !optimisticFile
            ? `'${relativePath}' does not exist.`
            : errorMessage(cause)
          : (fileAccess.error ??
            "This connection cannot read files. Connect to a different computer."),
    isPending: isQueryEnabled && (fileAccess.isPending || result.waiting),
    readError,
    isNotFile,
    // A folder error overrides cached contents retained across failed refreshes.
    isFile: !isNotFile && (data !== null || readError?.failure === "binary_file"),
    refresh,
  };
}
