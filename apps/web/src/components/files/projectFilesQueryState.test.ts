import type { ProjectReadFileResult } from "@t3tools/contracts";
import { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

const registryTasks = vi.hoisted(() => new Set<() => void>());

vi.mock("~/rpc/atomRegistry", async () => {
  const { AtomRegistry } = await import("effect/reactivity");
  return {
    appAtomRegistry: AtomRegistry.make({
      scheduleTask: (task) => {
        registryTasks.add(task);
        return () => {
          registryTasks.delete(task);
        };
      },
    }),
  };
});

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { FileSaveCoordinator } from "./fileSaveCoordinator";
import {
  clearProjectFileQueryData,
  confirmProjectFileQueryData,
  dropConfirmedFileAfterRead,
  getOptimisticProjectFileQueryData,
  getProjectFileDraftBase,
  getProjectFileRename,
  getProjectFileSaveStatus,
  getUnsavedProjectFileQueryData,
  renameProjectFile,
  resolveProjectFileQueryData,
  setProjectFileSaveFailed,
  setProjectFileQueryData,
} from "./projectFilesQueryState";

const environmentId = EnvironmentId.make("environment-project-files-query-test");
const optimisticFile = projectEnvironment.optimisticFile({
  environmentId,
  cwd: "/repo",
  relativePath: "convex.json",
});

function drainRegistryTasks(): void {
  while (registryTasks.size > 0) {
    const tasks = [...registryTasks];
    registryTasks.clear();
    for (const task of tasks) task();
  }
}

describe("project files queries", () => {
  afterEach(() => {
    clearProjectFileQueryData(environmentId, "/repo", "convex.json");
    drainRegistryTasks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("resumes an unsaved draft after closing the preview and restoring write access", async () => {
    vi.stubGlobal("window", {});
    vi.useFakeTimers();
    const closePreview = appAtomRegistry.mount(optimisticFile);
    let canWrite = true;
    const persist = vi.fn().mockResolvedValue(AsyncResult.success(undefined));
    const onPendingChange = vi.fn();
    const makeCoordinator = () =>
      new FileSaveCoordinator({
        debounceMs: 500,
        canPersist: () => canWrite,
        persist,
        onPendingChange,
        onConfirmed: (contents) =>
          confirmProjectFileQueryData(environmentId, "/repo", "convex.json", contents),
      });
    const initial = makeCoordinator();
    setProjectFileQueryData(environmentId, "/repo", "convex.json", "unsaved draft");
    initial.change("unsaved draft");
    canWrite = false;
    initial.dispose();
    closePreview();
    await vi.runAllTimersAsync();
    drainRegistryTasks();

    expect(persist).not.toHaveBeenCalled();
    expect(onPendingChange).toHaveBeenLastCalledWith(true);
    const unsaved = getUnsavedProjectFileQueryData(environmentId, "/repo", "convex.json");
    expect(unsaved?.contents).toBe("unsaved draft");

    canWrite = true;
    const reopened = makeCoordinator();
    reopened.change(unsaved!.contents);
    await vi.advanceTimersByTimeAsync(500);

    expect(persist).toHaveBeenCalledOnce();
    expect(persist).toHaveBeenCalledWith("unsaved draft");
    expect(onPendingChange).toHaveBeenLastCalledWith(false);
    expect(getUnsavedProjectFileQueryData(environmentId, "/repo", "convex.json")).toBeNull();
    reopened.dispose();
    drainRegistryTasks();
    expect(appAtomRegistry.getNodes().has(optimisticFile)).toBe(false);
  });

  it("remembers the saved text that a newer draft started from", () => {
    vi.stubGlobal("window", {});
    const base = () => getProjectFileDraftBase(environmentId, "/repo", "convex.json");
    setProjectFileQueryData(environmentId, "/repo", "convex.json", "first");
    setProjectFileQueryData(environmentId, "/repo", "convex.json", "second");
    expect(base()).toBeUndefined();

    // The save of "first" landed while "second" was typed: the disk now holds "first".
    confirmProjectFileQueryData(environmentId, "/repo", "convex.json", "first");
    expect(base()).toBe("first");

    confirmProjectFileQueryData(environmentId, "/repo", "convex.json", "second");
    setProjectFileQueryData(environmentId, "/repo", "convex.json", "third");
    expect(base()).toBe("second");
  });

  it("releases a retained unsaved draft when explicitly cleared", () => {
    setProjectFileQueryData(environmentId, "/repo", "convex.json", "first draft");
    setProjectFileQueryData(environmentId, "/repo", "convex.json", "latest draft");
    drainRegistryTasks();
    expect(getUnsavedProjectFileQueryData(environmentId, "/repo", "convex.json")?.contents).toBe(
      "latest draft",
    );

    clearProjectFileQueryData(environmentId, "/repo", "convex.json");
    drainRegistryTasks();
    expect(appAtomRegistry.getNodes().has(optimisticFile)).toBe(false);
  });

  it("keeps a reopened editor's newer draft pending when the old editor's write finishes", async () => {
    vi.stubGlobal("window", {});
    vi.useFakeTimers();
    let canWrite = true;
    const saved = AsyncResult.success(undefined);
    let finishFirstWrite!: (result: typeof saved) => void;
    const firstWrite = new Promise<typeof saved>((resolve) => {
      finishFirstWrite = resolve;
    });
    const persist = vi.fn().mockReturnValueOnce(firstWrite).mockResolvedValue(saved);
    const onPendingChange = vi.fn();
    const makeCoordinator = () =>
      new FileSaveCoordinator({
        debounceMs: 500,
        canPersist: () => canWrite,
        persist,
        onPendingChange,
        onConfirmed: (contents) =>
          confirmProjectFileQueryData(environmentId, "/repo", "convex.json", contents),
      });

    const initial = makeCoordinator();
    setProjectFileQueryData(environmentId, "/repo", "convex.json", "first draft");
    initial.change("first draft");
    await vi.advanceTimersByTimeAsync(500);
    initial.dispose();

    const reopened = makeCoordinator();
    setProjectFileQueryData(environmentId, "/repo", "convex.json", "newer draft");
    reopened.change("newer draft");
    canWrite = false;
    finishFirstWrite(saved);
    await vi.runAllTimersAsync();

    expect(persist).toHaveBeenCalledOnce();
    expect(onPendingChange).toHaveBeenLastCalledWith(true);
    expect(getUnsavedProjectFileQueryData(environmentId, "/repo", "convex.json")?.contents).toBe(
      "newer draft",
    );

    canWrite = true;
    reopened.change("newer draft");
    await vi.advanceTimersByTimeAsync(500);
    expect(persist).toHaveBeenLastCalledWith("newer draft");
    expect(onPendingChange).toHaveBeenLastCalledWith(false);
    expect(getUnsavedProjectFileQueryData(environmentId, "/repo", "convex.json")).toBeNull();
    reopened.dispose();
  });

  it("keeps the latest optimistic draft when an older write finishes", () => {
    vi.stubGlobal("window", {});
    const initial = {
      relativePath: "convex.json",
      contents: '{"nodeVersion":"20"}',
      byteLength: 20,
      truncated: false,
    } satisfies ProjectReadFileResult;
    setProjectFileQueryData(environmentId, "/repo", "convex.json", '{"nodeVersion":"220"}');
    setProjectFileQueryData(environmentId, "/repo", "convex.json", '{"nodeVersion":"22"}');

    expect(getOptimisticProjectFileQueryData(environmentId, "/repo", "convex.json")?.contents).toBe(
      '{"nodeVersion":"22"}',
    );

    expect(
      confirmProjectFileQueryData(environmentId, "/repo", "convex.json", '{"nodeVersion":"220"}'),
    ).toBe(false);

    expect(resolveProjectFileQueryData(environmentId, "/repo", "convex.json", initial)).toEqual({
      relativePath: "convex.json",
      contents: '{"nodeVersion":"22"}',
      byteLength: 20,
      truncated: false,
    });

    expect(
      confirmProjectFileQueryData(environmentId, "/repo", "convex.json", '{"nodeVersion":"22"}'),
    ).toBe(true);
  });

  it("shows a failed save until the next edit or a finished save", () => {
    vi.stubGlobal("window", {});
    const file = [environmentId, "/repo", "convex.json"] as const;
    const status = () => getProjectFileSaveStatus(appAtomRegistry.get(optimisticFile));
    expect(status()).toBe("saved");
    setProjectFileQueryData(...file, "draft");
    expect(status()).toBe("saving");
    setProjectFileSaveFailed(...file, true);
    expect(status()).toBe("failed");
    setProjectFileQueryData(...file, "longer draft");
    expect(status()).toBe("saving");
    confirmProjectFileQueryData(...file, "longer draft");
    setProjectFileSaveFailed(...file, true);
    expect(status()).toBe("saved");
  });

  it("shows a later disk change after the read that follows a save failed", () => {
    vi.stubGlobal("window", {});
    const file = [environmentId, "/repo", "convex.json"] as const;
    const closeEditor = appAtomRegistry.mount(optimisticFile);
    const text = () => getOptimisticProjectFileQueryData(...file)?.contents;
    const read = AsyncResult.success<ProjectReadFileResult>({
      relativePath: "convex.json",
      contents: "newer",
      byteLength: 5,
      truncated: false,
    });
    setProjectFileQueryData(...file, "draft");
    dropConfirmedFileAfterRead(optimisticFile, read);
    expect(text()).toBe("draft");

    confirmProjectFileQueryData(...file, "draft");
    dropConfirmedFileAfterRead(optimisticFile, AsyncResult.fail(new Error("offline")));
    dropConfirmedFileAfterRead(optimisticFile, AsyncResult.waiting(read));
    expect(text()).toBe("draft");
    dropConfirmedFileAfterRead(optimisticFile, read);
    expect(text()).toBeUndefined();
    closeEditor();
  });

  it("asks before the window closes only while text is unsaved", () => {
    const target = new EventTarget();
    vi.stubGlobal("addEventListener", target.addEventListener.bind(target));
    vi.stubGlobal("removeEventListener", target.removeEventListener.bind(target));
    const closes = () => target.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(closes()).toBe(true);
    setProjectFileQueryData(environmentId, "/repo", "convex.json", "draft");
    expect(closes()).toBe(false);
    confirmProjectFileQueryData(environmentId, "/repo", "convex.json", "draft");
    expect(closes()).toBe(true);
  });

  it("moves unsaved text to the new path after a rename", async () => {
    vi.stubGlobal("window", {});
    const from = [environmentId, "/repo", "convex.json"] as const;
    const to = [environmentId, "/repo", "renamed.json"] as const;
    setProjectFileQueryData(...from, "saved");
    confirmProjectFileQueryData(...from, "saved");
    setProjectFileQueryData(...from, "draft");

    let finish!: (renamed: boolean) => void;
    const rename = renameProjectFile(
      ...from,
      "renamed.json",
      () => new Promise((resolve) => (finish = resolve)),
    );
    // Typed while the server renames the file.
    setProjectFileQueryData(...from, "longer draft");
    finish(true);
    expect(await rename).toBe(true);

    expect(getUnsavedProjectFileQueryData(...from)).toBeNull();
    expect(getUnsavedProjectFileQueryData(...to)).toMatchObject({
      relativePath: "renamed.json",
      contents: "longer draft",
    });
    expect(getProjectFileDraftBase(...to)).toBe("saved");
    // The old editor asks this before it writes, so it cannot bring the old name back.
    expect(await getProjectFileRename(...from)).toBe(true);
    clearProjectFileQueryData(...to);
  });

  it("keeps unsaved text at its path when the server refuses a rename", async () => {
    vi.stubGlobal("window", {});
    const file = [environmentId, "/repo", "convex.json"] as const;
    setProjectFileQueryData(...file, "draft");
    expect(await renameProjectFile(...file, "taken.json", async () => false)).toBe(false);
    expect(getUnsavedProjectFileQueryData(...file)?.contents).toBe("draft");
    expect(getProjectFileRename(...file)).toBeUndefined();
  });
});
