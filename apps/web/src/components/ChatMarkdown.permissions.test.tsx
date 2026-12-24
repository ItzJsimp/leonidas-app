import {
  AuthOrchestrationOperateScope,
  EnvironmentId,
  ProjectId,
  ThreadId,
  type AuthEnvironmentScope,
  type EditorId,
  type ThreadLinkedPullRequest,
} from "@t3tools/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { AsyncResult } from "effect/reactivity";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

const state = vi.hoisted(() => ({
  allowed: true,
  listeners: new Set<() => void>(),
  openEditor: vi.fn(),
  updateMetadata: vi.fn(),
  search: vi.fn(),
  choose: vi.fn(),
  openFile: vi.fn(),
  openExternal: vi.fn(),
  openChangeRequest: vi.fn(),
  copy: vi.fn(),
  toast: vi.fn(),
  linkedPullRequest: null as ThreadLinkedPullRequest | null,
}));

vi.mock("@effect/atom-react", () => ({ useAtomValue: () => serverConfig }));
vi.mock("../hooks/useTheme", () => ({ useTheme: () => ({ resolvedTheme: "dark" }) }));
vi.mock("../hooks/useFileMetadata", () => ({ useFileMetadata: () => undefined }));
vi.mock("../hooks/useSettings", () => ({
  getClientSettings: () => DEFAULT_CLIENT_SETTINGS,
  useClientSettings: (select?: (value: typeof DEFAULT_CLIENT_SETTINGS) => unknown) =>
    select ? select(DEFAULT_CLIENT_SETTINGS) : DEFAULT_CLIENT_SETTINGS,
}));
vi.mock("./ui/tooltip", () => ({
  Tooltip: ({ children }: { children: ReactNode }) => children,
  TooltipTrigger: ({ render, children }: { render: ReactElement; children?: ReactNode }) =>
    children === undefined ? render : cloneElement(render, undefined, children),
  TooltipPopup: () => null,
}));
vi.mock("./chat/PierreEntryIcon", () => ({ PierreEntryIcon: () => null }));
vi.mock("./ui/toast", () => ({
  toastManager: { add: state.toast },
  stackedThreadToast: (value: unknown) => value,
}));
vi.mock("../state/use-atom-query-runner", () => ({ useAtomQueryRunner: () => state.search }));
vi.mock("../state/use-atom-command", () => ({
  useAtomCommand: (command: string) =>
    command === "updateMetadata" ? state.updateMetadata : state.openEditor,
}));
vi.mock("../state/session", async () => {
  const { useSyncExternalStore } = await import("react");
  const readEnvironmentScope = (id: EnvironmentId | null, scope: AuthEnvironmentScope) =>
    id !== null &&
    (scope !== AuthOrchestrationOperateScope || id !== threadRef.environmentId || state.allowed);
  return {
    // Asset atoms read these at module scope; the markdown tests only exercise
    // the task grant.
    environmentSession: {
      sessionStateAtom: () => ({}),
      preparedConnectionValueAtom: () => ({}),
    },
    readEnvironmentScope,
    useEnvironmentScope: (id: EnvironmentId | null, scope: AuthEnvironmentScope) =>
      useSyncExternalStore(
        (listener) => {
          state.listeners.add(listener);
          return () => state.listeners.delete(listener);
        },
        () => readEnvironmentScope(id, scope),
      ),
    usePreparedConnection: () => ({ _tag: "None" }),
  };
});
vi.mock("../state/server", async (importOriginal) => {
  const { Atom } = await import("effect/reactivity");
  return {
    ...(await importOriginal<typeof import("../state/server")>()),
    serverEnvironment: { configValueAtom: () => "config" },
    // The pull request link mode reads the environment's capabilities from here.
    environmentServerConfigsAtom: Atom.make(
      new Map([
        ["selected", { environment: { capabilities: { threadPullRequestLinking: true } } }],
      ]),
    ),
  };
});
vi.mock("../state/threads", () => ({
  threadEnvironment: { updateMetadata: "updateMetadata" },
}));
vi.mock("../state/entities", () => ({
  readEnvironmentSupportsServerBrowser: () => false,
  useServerConfigs: () => new Map([[threadRef.environmentId, serverConfig]]),
  readThreadShell: () => ({ linkedPullRequest: state.linkedPullRequest }),
  useProjects: () => [{ id: linkedPullRequest.projectId, environmentId: threadRef.environmentId }],
}));
vi.mock("../rightPanelStore", () => ({
  useRightPanelStore: { getState: () => ({ openFile: state.openFile }) },
}));
vi.mock("../remoteOpen", () => ({
  useRemoteOpenResolution: () => ({ state: { mode: "local-exec" }, isResolved: true }),
}));
vi.mock("../hooks/useLocalStorage", () => ({
  useLocalStorage: () => ["vscode", vi.fn()],
  getLocalStorageItem: () => "vscode",
  setLocalStorageItem: vi.fn(),
}));
vi.mock("../hooks/useCopyToClipboard", () => ({
  writeTextToClipboard: state.copy,
  useCopyToClipboard: () => ({ copyToClipboard: state.copy, isCopied: false }),
}));
vi.mock("../localApi", () => ({
  readLocalApi: () => ({
    contextMenu: { show: state.choose },
    shell: { openExternal: state.openExternal },
  }),
}));
vi.mock("~/lib/openPullRequestLink", () => ({
  resolvePullRequestPreviewTarget: () => null,
  findProjectForChangeRequest: (projects: readonly { id: ProjectId }[]) => projects[0],
  matchesLinkedPullRequestUrl: (candidate: ThreadLinkedPullRequest, href: string) =>
    candidate.url === href,
  parseChangeRequestUrl: (href: string) =>
    href === linkedPullRequest.url
      ? {
          host: "github.com",
          repository: linkedPullRequest.repository,
          number: linkedPullRequest.number,
        }
      : null,
  useOpenChangeRequestLink: () => state.openChangeRequest,
}));

import ChatMarkdown from "./ChatMarkdown";

const threadRef = {
  environmentId: EnvironmentId.make("selected"),
  threadId: ThreadId.make("thread"),
};
const linkedPullRequest: ThreadLinkedPullRequest = {
  projectId: ProjectId.make("project"),
  repository: "example/repo",
  number: 42,
  url: "https://github.com/example/repo/pull/42",
};
const serverConfig = {
  availableEditors: ["vscode", "file-manager"] as readonly EditorId[],
  shellRevealInFileManager: true,
  shellRevealInFileManagerKind: "xdg-open",
  environment: { platform: { os: "linux" }, capabilities: { threadPullRequestLinking: true } },
};
let renderer: ReactTestRenderer | undefined;

beforeEach(() => {
  state.allowed = true;
  state.listeners.clear();
  state.linkedPullRequest = null;
  state.openEditor.mockReset().mockResolvedValue(AsyncResult.success(undefined));
  state.updateMetadata.mockReset().mockResolvedValue(AsyncResult.success(undefined));
  state.search.mockReset().mockResolvedValue(AsyncResult.success({ entries: [] }));
  state.choose.mockReset().mockResolvedValue(null);
  state.openFile.mockReset();
  state.openExternal.mockReset().mockResolvedValue(undefined);
  state.openChangeRequest.mockReset().mockReturnValue(true);
  state.copy.mockReset().mockResolvedValue(undefined);
  state.toast.mockReset();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("window", {});
  vi.stubGlobal("navigator", { clipboard: { writeText: state.copy } });
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = undefined;
  vi.unstubAllGlobals();
});

async function renderMarkdown(text: string) {
  await act(async () => {
    renderer = create(<ChatMarkdown cwd="/work" threadRef={threadRef} text={text} />);
  });
}

function menuEvent() {
  return { preventDefault: vi.fn(), stopPropagation: vi.fn(), clientX: 10, clientY: 10 };
}

function anchor() {
  return renderer!.root.findByType("a");
}

async function openContextMenu() {
  await act(async () => anchor().props.onContextMenu(menuEvent()));
}

function offeredActions() {
  return state.choose.mock.lastCall![0].map((item: { id: string }) => item.id);
}

it("removes host actions after revocation while keeping file preview and copying", async () => {
  await renderMarkdown("[Readme](docs/readme.md)");
  await openContextMenu();
  expect(offeredActions()).toEqual(["open", "reveal", "copy-relative", "copy-full"]);
  await act(async () => {
    state.allowed = false;
    for (const listener of state.listeners) listener();
  });
  state.choose.mockResolvedValue("copy-full");
  await openContextMenu();
  expect(offeredActions()).toEqual(["copy-relative", "copy-full"]);
  expect(state.copy).toHaveBeenCalledWith("/work/docs/readme.md");
  await act(async () => anchor().props.onClick(menuEvent()));
  expect(state.openFile).toHaveBeenCalledWith(threadRef, "docs/readme.md", undefined);
  expect(state.openEditor).not.toHaveBeenCalled();
});

it("does not launch an editor after revocation during a native context menu", async () => {
  let choose: (action: string) => void = () => {
    throw new Error("Menu not opened");
  };
  state.choose.mockImplementationOnce(
    () =>
      new Promise<string>((resolve) => {
        choose = resolve;
      }),
  );
  await renderMarkdown("[Readme](docs/readme.md)");
  await openContextMenu();
  expect(offeredActions()).toContain("open");
  await act(async () => {
    state.allowed = false;
    choose("open");
  });
  expect(state.openEditor).not.toHaveBeenCalled();
});

it("does not reveal a file after revocation during its workspace lookup", async () => {
  let finishLookup: () => void = () => {
    throw new Error("Lookup not started");
  };
  state.search.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishLookup = () => resolve(AsyncResult.success({ entries: [] }));
      }),
  );
  state.choose.mockResolvedValue("reveal");
  await renderMarkdown("[Readme](readme.md)");
  await openContextMenu();
  expect(state.search).toHaveBeenCalledOnce();
  await act(async () => {
    state.allowed = false;
    finishLookup();
  });
  expect(state.openEditor).not.toHaveBeenCalled();
});

it.each([false, true])(
  "keeps PR links usable without offering metadata edits (linked=%s)",
  async (linked) => {
    state.allowed = false;
    state.linkedPullRequest = linked ? linkedPullRequest : null;
    state.choose.mockResolvedValue("open-external");
    await renderMarkdown(`[Review](${linkedPullRequest.url})`);
    await openContextMenu();
    expect(offeredActions()).toEqual(["open-external", "copy-link"]);
    expect(state.openExternal).toHaveBeenCalledWith(linkedPullRequest.url);
    expect(state.updateMetadata).not.toHaveBeenCalled();
  },
);

it.each(["link-to-thread", "unlink-from-thread"])(
  "rechecks %s after a native context menu returns",
  async (action) => {
    state.linkedPullRequest = action === "unlink-from-thread" ? linkedPullRequest : null;
    let choose: (action: string) => void = () => {
      throw new Error("Menu not opened");
    };
    state.choose.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          choose = resolve;
        }),
    );
    await renderMarkdown(`[Review](${linkedPullRequest.url})`);
    await openContextMenu();
    expect(offeredActions()).toContain(action);
    await act(async () => {
      state.allowed = false;
      choose(action);
    });
    expect(state.updateMetadata).not.toHaveBeenCalled();

    await act(async () => {
      state.allowed = true;
      for (const listener of state.listeners) listener();
    });
    state.choose.mockResolvedValue(action);
    await openContextMenu();
    expect(state.updateMetadata).toHaveBeenCalledExactlyOnceWith({
      environmentId: threadRef.environmentId,
      input: {
        threadId: threadRef.threadId,
        linkedPullRequest: action === "link-to-thread" ? linkedPullRequest : null,
      },
    });
  },
);

// The thread folder is /work, so a link relative to / reaches the file only
// through the parent-folder lookup.
function existingPaths(entries: Record<string, "file" | "directory">) {
  state.search.mockImplementation(async (target: { input: { path?: string } }) => {
    const path = target.input.path;
    if (path === undefined) return AsyncResult.success({ entries: [] });
    const kind = entries[path];
    return AsyncResult.success(kind ? { kind } : null);
  });
}

async function clickLink() {
  // A plain click reads the platform to tell it from an open-in-editor click.
  vi.stubGlobal("navigator", { clipboard: { writeText: state.copy }, platform: "Linux x86_64" });
  await act(async () => anchor().props.onClick(menuEvent()));
}

it("opens a repo-root link from the nearest parent folder that has it", async () => {
  existingPaths({ "/handoff-docs/x.md": "file" });
  await renderMarkdown("[Handoff](handoff-docs/x.md)");
  await clickLink();
  expect(state.openFile).toHaveBeenCalledExactlyOnceWith(
    threadRef,
    "/handoff-docs/x.md",
    undefined,
  );
});

it("keeps the workspace path when the file exists in the thread folder", async () => {
  existingPaths({ "/work/handoff-docs/x.md": "file", "/handoff-docs/x.md": "file" });
  await renderMarkdown("[Handoff](handoff-docs/x.md)");
  await clickLink();
  expect(state.openFile).toHaveBeenCalledExactlyOnceWith(threadRef, "handoff-docs/x.md", undefined);
});

it("opens the link as written when no folder has the file", async () => {
  existingPaths({});
  await renderMarkdown("[Handoff](handoff-docs/x.md)");
  await clickLink();
  expect(state.openFile).toHaveBeenCalledExactlyOnceWith(threadRef, "handoff-docs/x.md", undefined);
});

it("reveals a parent-folder directory in the system file manager", async () => {
  existingPaths({ "/notes/handoff": "directory" });
  await renderMarkdown("[Notes](notes/handoff)");
  await clickLink();
  expect(state.openEditor).toHaveBeenCalledExactlyOnceWith({
    environmentId: threadRef.environmentId,
    input: { cwd: "/notes/handoff", editor: "file-manager", reveal: true },
  });
  expect(state.openFile).not.toHaveBeenCalled();
});

it("opens a parent-folder directory in the panel without host actions", async () => {
  state.allowed = false;
  existingPaths({ "/notes/handoff": "directory" });
  await renderMarkdown("[Notes](notes/handoff)");
  await clickLink();
  expect(state.openEditor).not.toHaveBeenCalled();
  expect(state.openFile).toHaveBeenCalledExactlyOnceWith(threadRef, "/notes/handoff", undefined);
});

it("leaves a pull request link in a chat to the browser and keeps it in the panel on a pull request page", async () => {
  const click = async () => {
    const event = { ...menuEvent(), defaultPrevented: false, metaKey: false, ctrlKey: false };
    await act(async () => anchor().props.onClick(event));
    return event;
  };
  await renderMarkdown(`[PR 42](${linkedPullRequest.url})`);
  expect(anchor().props).toMatchObject({ href: linkedPullRequest.url, target: "_blank" });
  expect((await click()).preventDefault).not.toHaveBeenCalled();
  expect(state.openChangeRequest).not.toHaveBeenCalled();

  await act(async () => {
    renderer!.update(
      <ChatMarkdown
        cwd="/work"
        threadRef={threadRef}
        pullRequestPanelRef={threadRef}
        text={`[PR 42](${linkedPullRequest.url})`}
      />,
    );
  });
  await click();
  expect(state.openChangeRequest).toHaveBeenCalledOnce();
});
