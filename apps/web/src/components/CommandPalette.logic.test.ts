import { describe, expect, it, vi } from "vite-plus/test";
import { EnvironmentId, ProjectId, ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import type { Project, Thread } from "../types";
import { makeThreadFixture } from "../test-fixtures";
import { threadSearchMatchKey } from "@t3tools/client-runtime/state/thread-search";
import { searchSidebarThreads } from "./Sidebar.logic";
import {
  buildBrowseGroups,
  buildCommandPaletteProjectMetadata,
  buildCommandPaletteRows,
  buildProjectActionItems,
  buildThreadActionItems,
  buildLinkedThreadActionItems,
  filterPinnedBrowseEntries,
  filterCommandPaletteGroups,
  findHighlightedCommandPaletteItem,
  groupProjectsByDevice,
  reduceCommandPaletteUiState,
  createCommandPaletteSearchState,
  reduceCommandPaletteSearchState,
  type CommandPaletteActionItem,
  type CommandPaletteGroup,
  type CommandPaletteUiState,
} from "./CommandPalette.logic";

describe("linked pull request chat navigation", () => {
  it("keeps archived relations searchable and routes them through the PR computer", async () => {
    const environmentId = EnvironmentId.make("remote");
    const id = ThreadId.make("archived-thread");
    const runThread = vi.fn(async () => {});
    const query = "https://github.com/acme/web/pull/42";
    const linkedThreads = {
      environmentId,
      threads: [
        {
          id,
          projectId: ProjectId.make("project"),
          title: "Completed work",
          archivedAt: "2026-09-01T00:00:00.000Z",
        },
      ],
    };
    const state = reduceCommandPaletteUiState(
      { open: false, mode: "command", openIntent: null },
      {
        _tag: "OpenSearch",
        query,
        linkedThreads,
      },
    );
    expect(state.openIntent).toEqual({ kind: "search", query, linkedThreads });
    const items = buildLinkedThreadActionItems({ ...linkedThreads, query, icon: null, runThread });
    const groups = filterCommandPaletteGroups({
      activeGroups: [],
      query,
      isInSubmenu: false,
      projectSearchItems: [],
      settingsSearchItems: [],
      threadSearchItems: items,
    });
    expect(groups.flatMap((group) => group.items)).toEqual(items);
    expect(items[0]?.description).toBe("Archived chat");
    await items[0]?.run();
    expect(runThread).toHaveBeenCalledWith({ environmentId, id });
  });
});

describe("chat order in the command palette", () => {
  const chat = (
    id: string,
    title: string,
    searchRecency: number,
    contentSnippet?: string,
  ): CommandPaletteActionItem => ({
    kind: "action",
    value: `thread:${id}`,
    searchTerms: [title, contentSnippet ?? ""],
    title,
    icon: null,
    searchRecency,
    threadMatchFields: [title],
    ...(contentSnippet === undefined
      ? {}
      : {
          threadContentMatch: { source: "user" as const, snippet: contentSnippet, query: "skill" },
        }),
    run: async () => {},
  });

  it("keeps a title match first, then lists content matches newest first", () => {
    const titleHit = chat("title", "Skill audit", 1_000);
    const olderContent = chat("older", "Plan the launch", 2_000, "the skill list looks cramped");
    const newerContent = chat("newer", "Fix the spacing", 3_000, "skill rows need padding");
    const [group] = filterCommandPaletteGroups({
      activeGroups: [],
      query: "skill",
      isInSubmenu: false,
      projectSearchItems: [],
      settingsSearchItems: [],
      threadSearchItems: [olderContent, titleHit, newerContent],
    });
    expect(group?.items.map((item) => item.value)).toEqual([
      "thread:title",
      "thread:newer",
      "thread:older",
    ]);
  });
});

describe("buildCommandPaletteProjectMetadata", () => {
  const localEnvironmentId = EnvironmentId.make("environment-local");
  const remoteEnvironmentId = EnvironmentId.make("environment-build-box");
  const locations = new Map([
    [localEnvironmentId, { kind: "local" as const, label: "Local", machine: "laptop" as const }],
    [
      remoteEnvironmentId,
      { kind: "remote" as const, label: "Build box", machine: "server" as const },
    ],
  ]);

  it("makes every member computer and path searchable", () => {
    const metadata = buildCommandPaletteProjectMetadata({
      projects: [
        {
          environmentId: localEnvironmentId,
          title: "Leonidas",
          workspaceRoot: "/Users/theo/Projects/t3code",
        },
        {
          environmentId: remoteEnvironmentId,
          title: "t3code",
          workspaceRoot: "/srv/t3code",
        },
      ],
      locationByEnvironmentId: locations,
    });

    expect(metadata.searchTerms).toEqual([
      "Leonidas",
      "/Users/theo/Projects/t3code",
      "Local",
      "t3code",
      "/srv/t3code",
      "Build box",
    ]);
    expect(metadata.environmentLabels).toEqual(["Local", "Build box"]);

    const [filteredGroup] = filterCommandPaletteGroups({
      activeGroups: [],
      query: "build box",
      isInSubmenu: false,
      projectSearchItems: [
        {
          kind: "action",
          value: "project:t3code",
          title: "Leonidas",
          searchTerms: metadata.searchTerms,
          icon: null,
          run: async () => undefined,
        },
      ],
      threadSearchItems: [],
    });
    expect(filteredGroup?.items).toHaveLength(1);
  });

  it("deduplicates grouped checkouts by computer", () => {
    const metadata = buildCommandPaletteProjectMetadata({
      projects: [
        {
          environmentId: remoteEnvironmentId,
          title: "Leonidas",
          workspaceRoot: "/srv/t3code",
        },
        {
          environmentId: remoteEnvironmentId,
          title: "Leonidas separate copy",
          workspaceRoot: "/srv/t3code-feature",
        },
      ],
      locationByEnvironmentId: locations,
    });

    expect(metadata.environmentLabels).toEqual(["Build box"]);
  });

  it("deduplicates distinct computers with the same label", () => {
    const secondRemoteEnvironmentId = EnvironmentId.make("environment-build-box-2");
    const metadata = buildCommandPaletteProjectMetadata({
      projects: [
        {
          environmentId: remoteEnvironmentId,
          title: "Leonidas",
          workspaceRoot: "/srv/t3code",
        },
        {
          environmentId: secondRemoteEnvironmentId,
          title: "Leonidas mirror",
          workspaceRoot: "/srv/mirror/t3code",
        },
      ],
      locationByEnvironmentId: new Map([
        [remoteEnvironmentId, { label: "Build box" }],
        [secondRemoteEnvironmentId, { label: "Build box" }],
      ]),
    });

    expect(metadata.environmentLabels).toEqual(["Build box"]);
  });

  it("uses a human-readable fallback when presentation data is unavailable", () => {
    const metadata = buildCommandPaletteProjectMetadata({
      projects: [
        {
          environmentId: remoteEnvironmentId,
          title: "Leonidas",
          workspaceRoot: "/srv/t3code",
        },
      ],
      locationByEnvironmentId: new Map(),
    });

    expect(metadata.searchTerms).toContain("Remote");
    expect(metadata.environmentLabels).toEqual(["Remote"]);
  });
});

describe("reduceCommandPaletteUiState", () => {
  const closedState = { open: false, mode: "command", openIntent: null } as const;

  it("toggles each overlay mode open and closed", () => {
    const filesOpen = reduceCommandPaletteUiState(closedState, {
      _tag: "ToggleMode",
      mode: "files",
    });
    expect(filesOpen).toEqual({ open: true, mode: "files", openIntent: null });

    const contentOpen = reduceCommandPaletteUiState(filesOpen, {
      _tag: "ToggleMode",
      mode: "content",
    });
    expect(contentOpen).toEqual({ open: true, mode: "content", openIntent: null });

    expect(
      reduceCommandPaletteUiState(contentOpen, { _tag: "ToggleMode", mode: "content" }),
    ).toEqual({ open: false, mode: "content", openIntent: null });
  });

  it("switches between open modes without closing", () => {
    const filesOpen = reduceCommandPaletteUiState(closedState, {
      _tag: "ToggleMode",
      mode: "files",
    });
    expect(reduceCommandPaletteUiState(filesOpen, { _tag: "ToggleMode", mode: "command" })).toEqual(
      {
        open: true,
        mode: "command",
        openIntent: null,
      },
    );
  });

  it("opens PR search from another overlay and replaces an earlier search", () => {
    const first = reduceCommandPaletteUiState(
      { open: true, mode: "files", openIntent: null },
      {
        _tag: "OpenSearch",
        query: "https://github.com/acme/web/pull/7",
      },
    );
    expect(first).toEqual({
      open: true,
      mode: "command",
      openIntent: { kind: "search", query: "https://github.com/acme/web/pull/7" },
    });
    const second = reduceCommandPaletteUiState(first, {
      _tag: "OpenSearch",
      query: "https://github.com/acme/web/pull/8",
    });
    expect(second.openIntent).toEqual({
      kind: "search",
      query: "https://github.com/acme/web/pull/8",
    });
    expect(
      reduceCommandPaletteUiState(second, { _tag: "SetOpen", open: false }).openIntent,
    ).toBeNull();
  });

  it("routes open intents to command mode", () => {
    const filesOpen = reduceCommandPaletteUiState(closedState, {
      _tag: "ToggleMode",
      mode: "files",
    });
    expect(reduceCommandPaletteUiState(filesOpen, { _tag: "OpenAddProject" })).toEqual({
      open: true,
      mode: "command",
      openIntent: { kind: "add-project" },
    });
    const request = { source: "git-link", firstMessage: "A shop" } as const;
    expect(
      reduceCommandPaletteUiState(filesOpen, { _tag: "OpenAddProject", request }).openIntent,
    ).toEqual({ kind: "add-project", ...request });
    expect(reduceCommandPaletteUiState(filesOpen, { _tag: "OpenNewThreadIn" })).toEqual({
      open: true,
      mode: "command",
      openIntent: { kind: "new-thread-in" },
    });
  });

  it("preserves the mode on close and resets it on open", () => {
    const filesOpen = reduceCommandPaletteUiState(closedState, {
      _tag: "ToggleMode",
      mode: "files",
    });

    expect(reduceCommandPaletteUiState(filesOpen, { _tag: "SetOpen", open: false })).toEqual({
      open: false,
      mode: "files",
      openIntent: null,
    });
    expect(reduceCommandPaletteUiState(filesOpen, { _tag: "SetOpen", open: true })).toEqual({
      open: true,
      mode: "command",
      openIntent: null,
    });
  });
});

const LOCAL_ENVIRONMENT_ID = EnvironmentId.make("environment-local");
const PROJECT_ID = ProjectId.make("project-1");

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: PROJECT_ID,
    environmentId: LOCAL_ENVIRONMENT_ID,
    title: "Project",
    workspaceRoot: "/workspace/project",
    defaultModelSelection: null,
    scripts: [],
    createdAt: "2026-03-01T00:00:00.000Z",
    updatedAt: "2026-03-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeThread(overrides: Partial<Thread> = {}): Thread {
  return makeThreadFixture({
    id: ThreadId.make("thread-1"),
    environmentId: LOCAL_ENVIRONMENT_ID,
    projectId: PROJECT_ID,
    title: "Chat",
    modelSelection: { instanceId: ProviderInstanceId.make("codex"), model: "gpt-5" },
    runtimeMode: "full-access",
    interactionMode: "default",
    runtime: null,
    messages: [],
    proposedPlans: [],
    createdAt: "2026-03-01T00:00:00.000Z",
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    deletedAt: null,
    updatedAt: "2026-03-01T00:00:00.000Z",
    latestRun: null,
    branch: null,
    worktreePath: null,
    ...overrides,
  });
}

describe("buildProjectActionItems", () => {
  it("shows the grouped display name but keeps the real title for icons", () => {
    const project = makeProject({ title: "fleet", workspaceRoot: "/Users/theo/Code/p/fleet" });
    const iconTitles: string[] = [];
    const [item] = buildProjectActionItems({
      projects: [{ ...project, displayName: "t3dotgg/fleet" }],
      valuePrefix: "project",
      icon: (candidate) => {
        iconTitles.push(candidate.title);
        return null;
      },
      runProject: async () => undefined,
    });

    expect(item?.title).toBe("t3dotgg/fleet");
    expect(item?.searchTerms).toEqual(
      expect.arrayContaining(["t3dotgg/fleet", "fleet", "/Users/theo/Code/p/fleet"]),
    );
    expect(iconTitles).toEqual(["fleet"]);
  });
});

describe("groupProjectsByDevice", () => {
  const laptop = EnvironmentId.make("env-laptop");
  const desktop = EnvironmentId.make("env-desktop");
  const phone = EnvironmentId.make("env-phone");
  const row = (environmentId: EnvironmentId, name: string) => ({ environmentId, name });

  it("lists this computer first, then each other computer with all its projects", () => {
    const sections = groupProjectsByDevice({
      projects: [
        row(desktop, "a"),
        row(laptop, "leonidas"),
        row(desktop, "b"),
        row(phone, "c"),
        row(desktop, "d"),
      ],
      primaryEnvironmentId: laptop,
    });
    expect(sections.map((s) => [s.environmentId, s.projects.map((p) => p.name)])).toEqual([
      [laptop, ["leonidas"]],
      [desktop, ["a", "b", "d"]],
      [phone, ["c"]],
    ]);
  });

  it("keeps this computer first on every computer", () => {
    const projects = [row(desktop, "y"), row(laptop, "x")];
    const idsFrom = (primaryEnvironmentId: EnvironmentId) =>
      groupProjectsByDevice({ projects, primaryEnvironmentId }).map((s) => s.environmentId);
    expect(idsFrom(laptop)).toEqual([laptop, desktop]);
    expect(idsFrom(desktop)).toEqual([desktop, laptop]);
  });

  it("returns no sections for no projects", () => {
    expect(
      groupProjectsByDevice({
        projects: [],
        primaryEnvironmentId: laptop,
      }),
    ).toEqual([]);
  });
});

describe("buildThreadActionItems", () => {
  it("orders chats by most recent activity and formats timestamps from updatedAt", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-25T12:00:00.000Z"));

    try {
      const items = buildThreadActionItems({
        threads: [
          makeThread({
            id: ThreadId.make("thread-older"),
            title: "Older chat",
            updatedAt: "2026-03-24T12:00:00.000Z",
          }),
          makeThread({
            id: ThreadId.make("thread-newer"),
            title: "Newer chat",
            createdAt: "2026-03-20T00:00:00.000Z",
            updatedAt: "2026-03-20T00:00:00.000Z",
          }),
        ],
        projectTitleById: new Map([[PROJECT_ID, "Project"]]),
        sortOrder: "updated_at",
        icon: null,
        runThread: async (_thread) => undefined,
      });

      expect(items.map((item) => item.value)).toEqual([
        "thread:thread-older",
        "thread:thread-newer",
      ]);
      expect(items[0]?.timestamp).toBe("1d ago");
      expect(items[1]?.timestamp).toBe("5d ago");
    } finally {
      vi.useRealTimers();
    }
  });

  it("ranks chat title matches ahead of contextual project-name matches", () => {
    const threadItems = buildThreadActionItems({
      threads: [
        makeThread({
          id: ThreadId.make("thread-context-match"),
          title: "Fix navbar spacing",
          updatedAt: "2026-03-20T00:00:00.000Z",
        }),
        makeThread({
          id: ThreadId.make("thread-title-match"),
          title: "Project kickoff notes",
          createdAt: "2026-03-02T00:00:00.000Z",
          updatedAt: "2026-03-19T00:00:00.000Z",
        }),
      ],
      projectTitleById: new Map([[PROJECT_ID, "Project"]]),
      sortOrder: "updated_at",
      icon: null,
      runThread: async (_thread) => undefined,
    });

    const groups = filterCommandPaletteGroups({
      activeGroups: [],
      query: "project",
      isInSubmenu: false,
      projectSearchItems: [],
      threadSearchItems: threadItems,
    });

    expect(groups).toHaveLength(1);
    expect(groups[0]?.value).toBe("threads-search");
    expect(groups[0]?.items.map((item) => item.value)).toEqual([
      "thread:thread-title-match",
      "thread:thread-context-match",
    ]);
  });

  it("orders title matches by recent activity before older prefix matches", () => {
    const threads = [
      makeThread({
        id: ThreadId.make("old-prefix"),
        title: "Convex InvalidCursor in Convex chats query",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-02T00:00:00.000Z",
      }),
      makeThread({
        id: ThreadId.make("recent-title"),
        title: "Disable Convex schema validation",
        createdAt: "2025-12-01T00:00:00.000Z",
        updatedAt: "2026-03-24T00:00:00.000Z",
      }),
      makeThread({
        id: ThreadId.make("recent-content"),
        title: "Fix schema validation",
        createdAt: "2026-03-25T00:00:00.000Z",
        updatedAt: "2026-03-25T00:00:00.000Z",
      }),
    ];
    const items = buildThreadActionItems({
      threads,
      projectTitleById: new Map([[PROJECT_ID, "Leonidas"]]),
      sortOrder: "created_at",
      icon: null,
      getContentMatch: (thread) =>
        thread.id === ThreadId.make("recent-content")
          ? { source: "user", snippet: "Please check Convex", query: "convex" }
          : undefined,
      runThread: async () => undefined,
    });

    const groups = filterCommandPaletteGroups({
      activeGroups: [],
      query: "convex",
      isInSubmenu: false,
      projectSearchItems: [],
      threadSearchItems: items,
    });

    expect(groups[0]?.items.map((item) => item.value)).toEqual([
      "thread:recent-title",
      "thread:old-prefix",
      "thread:recent-content",
    ]);
  });

  it("preserves chat project-name matches when there is no stronger title match", () => {
    const group: CommandPaletteGroup = {
      value: "threads-search",
      label: "Chats",
      items: [
        {
          kind: "action",
          value: "thread:project-context-only",
          searchTerms: ["Fix navbar spacing", "Project"],
          title: "Fix navbar spacing",
          description: "Project",
          icon: null,
          run: async () => undefined,
        },
      ],
    };

    const groups = filterCommandPaletteGroups({
      activeGroups: [group],
      query: "project",
      isInSubmenu: false,
      projectSearchItems: [],
      threadSearchItems: [],
    });

    expect(groups).toHaveLength(1);
    expect(groups[0]?.items.map((item) => item.value)).toEqual(["thread:project-context-only"]);
  });

  it("ranks an order-independent setting title match above a split context match", () => {
    const settingsSearchItems = [
      {
        kind: "action" as const,
        value: "setting:context-match",
        searchTerms: ["Pairing settings", "remote backend"],
        title: "Context match",
        icon: null,
        run: async () => undefined,
      },
      {
        kind: "action" as const,
        value: "setting:remote-pairing",
        searchTerms: ["Remote pairing", "connections"],
        title: "Remote pairing",
        icon: null,
        run: async () => undefined,
      },
    ];

    const groups = filterCommandPaletteGroups({
      activeGroups: [],
      query: "pairing remote",
      isInSubmenu: false,
      projectSearchItems: [],
      settingsSearchItems,
      threadSearchItems: [],
    });

    expect(groups).toHaveLength(1);
    expect(groups[0]?.value).toBe("settings-search");
    expect(groups[0]?.items.map((item) => item.value)).toEqual([
      "setting:remote-pairing",
      "setting:context-match",
    ]);
  });

  it("keeps accent-insensitive setting results", () => {
    const groups = filterCommandPaletteGroups({
      activeGroups: [],
      query: "thè\u{1ab0}mes",
      isInSubmenu: false,
      projectSearchItems: [],
      settingsSearchItems: [
        {
          kind: "action",
          value: "setting:theme",
          searchTerms: ["Themes", "Appearance"],
          title: "Themes",
          icon: null,
          run: async () => undefined,
        },
      ],
      threadSearchItems: [],
    });

    expect(groups[0]?.items.map((item) => item.value)).toEqual(["setting:theme"]);
  });

  it("normalizes case independently of the host locale", () => {
    const toLocaleLowerCase = String.prototype.toLocaleLowerCase;
    const localeLowerCase = vi
      .spyOn(String.prototype, "toLocaleLowerCase")
      .mockImplementation(function (this: string) {
        return toLocaleLowerCase.call(this, "tr");
      });
    try {
      const groups = filterCommandPaletteGroups({
        activeGroups: [],
        query: "GIT",
        isInSubmenu: false,
        projectSearchItems: [],
        threadSearchItems: [],
        settingsSearchItems: [
          {
            kind: "action",
            value: "setting:version-control",
            title: "Version control",
            searchTerms: ["git"],
            icon: null,
            run: async () => undefined,
          },
        ],
      });
      expect(groups.flatMap((group) => group.items.map((item) => item.value))).toEqual([
        "setting:version-control",
      ]);
    } finally {
      localeLowerCase.mockRestore();
    }
  });

  it("keeps message excerpts searchable without replacing chat metadata", () => {
    const [item] = buildThreadActionItems({
      threads: [makeThread({ branch: "feat/search" })],
      projectTitleById: new Map([[PROJECT_ID, "Leonidas"]]),
      sortOrder: "updated_at",
      icon: null,
      getContentMatch: () => ({
        source: "assistant",
        snippet: "The relay reconnect is now bounded.",
        query: "reconnect",
      }),
      runThread: async (_thread) => undefined,
    });

    expect(item?.searchTerms).toContain("The relay reconnect is now bounded.");
    expect(item?.threadContentMatch).toEqual({
      source: "assistant",
      snippet: "The relay reconnect is now bounded.",
      query: "reconnect",
    });
    expect(item?.description).toBe("Leonidas · #feat/search");
  });

  it("surfaces chats when the query is their ID, without outranking title matches", () => {
    const idThread = makeThread({
      id: ThreadId.make("thread-alpha-1234"),
      title: "Unrelated work",
      updatedAt: "2026-03-05T00:00:00.000Z",
    });
    const titleThread = makeThread({
      id: ThreadId.make("thread-other-9999"),
      title: "Fix thread-alpha-1234 flakes",
      updatedAt: "2026-03-04T00:00:00.000Z",
    });
    const items = buildThreadActionItems({
      threads: [idThread, titleThread],
      projectTitleById: new Map([[PROJECT_ID, "Leonidas"]]),
      sortOrder: "updated_at",
      icon: null,
      runThread: async (_thread) => undefined,
    });

    const groups = filterCommandPaletteGroups({
      activeGroups: [],
      query: "  THREAD-ALPHA-1234  ",
      isInSubmenu: false,
      projectSearchItems: [],
      settingsSearchItems: [],
      threadSearchItems: items,
    });

    expect(groups.flatMap((group) => group.items)).toEqual([
      expect.objectContaining({ value: `thread:${titleThread.id}` }),
      expect.objectContaining({ value: `thread:${idThread.id}` }),
    ]);
  });

  it("prefers renderDescription when provided", () => {
    const [item] = buildThreadActionItems({
      threads: [makeThread({ branch: "feat/search", worktreePath: "/tmp/wt" })],
      projectTitleById: new Map([[PROJECT_ID, "Leonidas"]]),
      sortOrder: "updated_at",
      icon: null,
      renderDescription: (thread, { projectTitle }) =>
        `${projectTitle}:${thread.branch}:${thread.worktreePath ? "wt" : "local"}`,
      runThread: async (_thread) => undefined,
    });

    expect(item?.description).toBe("Leonidas:feat/search:wt");
  });

  it("filters archived chats out of chat search items", () => {
    const items = buildThreadActionItems({
      threads: [
        makeThread({
          id: ThreadId.make("thread-active"),
          title: "Active chat",
          createdAt: "2026-03-02T00:00:00.000Z",
          updatedAt: "2026-03-19T00:00:00.000Z",
        }),
        makeThread({
          id: ThreadId.make("thread-archived"),
          title: "Archived chat",
          archivedAt: "2026-03-20T00:00:00.000Z",
          updatedAt: "2026-03-20T00:00:00.000Z",
        }),
      ],
      projectTitleById: new Map([[PROJECT_ID, "Project"]]),
      sortOrder: "updated_at",
      icon: null,
      runThread: async (_thread) => undefined,
    });

    expect(items.map((item) => item.value)).toEqual(["thread:thread-active"]);
  });
});

describe("buildBrowseGroups", () => {
  it("waits for asynchronous browse navigation actions", async () => {
    let finishNavigation: (() => void) | undefined;
    const browseTo = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishNavigation = resolve;
        }),
    );
    const groups = buildBrowseGroups({
      browseEntries: [{ name: "Downloads", fullPath: "/Users/test/Downloads" }],
      browseQuery: "~/",
      canBrowseUp: false,
      upIcon: null,
      directoryIcon: null,
      browseUp: vi.fn(),
      browseTo,
    });
    const item = groups[0]?.items[0];
    if (!item || item.kind !== "action") {
      throw new Error("Expected a browse action");
    }

    let actionSettled = false;
    const action = item.run().then(() => {
      actionSettled = true;
    });
    await Promise.resolve();

    expect(browseTo).toHaveBeenCalledWith("Downloads");
    expect(actionSettled).toBe(false);

    finishNavigation?.();
    await action;
    expect(actionSettled).toBe(true);
  });
});

describe("filterPinnedBrowseEntries", () => {
  const entries = [
    { name: "repo", fullPath: "/projects/repo" },
    { name: "work", fullPath: "/projects/work" },
  ];

  it("shows sibling folders without losing an existing pinned destination", () => {
    expect(
      filterPinnedBrowseEntries({
        browseEntries: entries,
        filterQuery: "repo",
        pinnedDirectoryName: "repo",
        caseSensitive: true,
      }),
    ).toEqual({ visibleEntries: entries, exactEntry: entries[0] });
  });

  it("matches an existing pinned destination without Windows casing", () => {
    const windowsEntries = [
      { name: "Repo", fullPath: "C:\\projects\\Repo" },
      { name: "work", fullPath: "C:\\projects\\work" },
    ];
    expect(
      filterPinnedBrowseEntries({
        browseEntries: windowsEntries,
        filterQuery: "repo",
        pinnedDirectoryName: "repo",
        caseSensitive: false,
      }),
    ).toEqual({
      visibleEntries: windowsEntries,
      exactEntry: windowsEntries[0],
    });
  });
});

it.each([
  "#10839",
  "10839",
  "pingdotgg/t3code#10839",
  "https://github.com/pingdotgg/t3code/pull/10839",
])("finds linked chats from PR query %s", (query) => {
  const items = buildThreadActionItems({
    threads: [
      makeThread({
        title: "Implementation",
        pullRequests: [
          {
            host: "github.com",
            repository: "pingdotgg/t3code",
            number: 10839,
            url: "https://github.com/pingdotgg/t3code/pull/10839",
            source: "manual",
            linkedAt: "2026-09-08T00:00:00Z",
            snapshot: null,
            stack: null,
          },
        ],
      }),
      makeThread({ id: ThreadId.make("unrelated"), title: "Other work" }),
    ],
    projectTitleById: new Map(),
    sortOrder: "updated_at",
    icon: null,
    runThread: async () => undefined,
  });
  const groups = filterCommandPaletteGroups({
    activeGroups: [],
    query,
    isInSubmenu: false,
    projectSearchItems: [],
    threadSearchItems: items,
  });
  expect(groups.flatMap((group) => group.items.map((item) => item.title))).toEqual([
    "Implementation",
  ]);
});

describe("filterCommandPaletteGroups", () => {
  it("sorts secondary settings results after other matches", () => {
    const item = (value: string, title: string, secondary?: boolean) =>
      ({
        kind: "action",
        value,
        title,
        searchTerms: [title, "General"],
        icon: null,
        run: async () => undefined,
        ...(secondary ? { secondary } : {}),
      }) satisfies CommandPaletteActionItem;
    const [group] = filterCommandPaletteGroups({
      activeGroups: [],
      query: "model",
      isInSubmenu: false,
      projectSearchItems: [],
      settingsSearchItems: [
        item("setting:keybinding-modelPicker.toggle", "Model Picker: Toggle", true),
        item("setting:default-model", "Default model"),
      ],
      threadSearchItems: [],
    });
    expect(group?.items.map((entry) => entry.value)).toEqual([
      "setting:default-model",
      "setting:keybinding-modelPicker.toggle",
    ]);
  });
});

describe("virtualized command palette rows", () => {
  const action = (value: string, disabled = false): CommandPaletteActionItem => ({
    kind: "action",
    value,
    searchTerms: [],
    title: value,
    icon: null,
    ...(disabled ? { disabled } : {}),
    run: async () => {},
  });
  const groups: CommandPaletteGroup[] = [
    { value: "actions", label: "Actions", items: [action("new-thread"), action("offline", true)] },
    { value: "threads", label: "Chats", items: [action("thread-a"), action("thread-b")] },
  ];

  it("keeps group order and headings while indexing only enabled items", () => {
    const { rows, itemValues, rowIndexByItemIndex } = buildCommandPaletteRows(groups);

    expect(rows.map((row) => (row.kind === "label" ? `# ${row.label}` : row.key))).toEqual([
      "# Actions",
      "actions:new-thread",
      "actions:offline",
      "# Chats",
      "threads:thread-a",
      "threads:thread-b",
    ]);
    expect(itemValues).toEqual(["new-thread", "thread-a", "thread-b"]);
    expect(rowIndexByItemIndex).toEqual([1, 4, 5]);
    expect(rows.flatMap((row) => (row.kind === "item" ? [row.itemIndex] : []))).toEqual([
      0,
      null,
      1,
      2,
    ]);
  });

  it("resolves Enter to the highlighted item without needing its row mounted", () => {
    expect(findHighlightedCommandPaletteItem(groups, "thread-b")?.value).toBe("thread-b");
    expect(findHighlightedCommandPaletteItem(groups, "offline")).toBeNull();
    expect(findHighlightedCommandPaletteItem(groups, null)).toBeNull();
  });
});

describe("command palette search return", () => {
  const picker = { addonIcon: null, groups: [] };

  it("restores each parent query when backing out of nested pickers", () => {
    let state = createCommandPaletteSearchState(">new thread");
    state = reduceCommandPaletteSearchState(state, { type: "push", view: picker });
    expect(state.query).toBe("");
    state = reduceCommandPaletteSearchState(state, { type: "query", query: "remote project" });
    state = reduceCommandPaletteSearchState(state, {
      type: "push",
      view: { ...picker, initialQuery: "~/" },
    });
    expect(state.query).toBe("~/");

    state = reduceCommandPaletteSearchState(state, { type: "query", query: "" });
    state = reduceCommandPaletteSearchState(state, { type: "back" });
    expect(state.query).toBe("remote project");
    expect(state.views).toHaveLength(1);
    state = reduceCommandPaletteSearchState(state, { type: "back" });
    expect(state.query).toBe(">new thread");
    expect(state.views).toHaveLength(0);
  });

  it("cannot return to an old picker after a new search replaces it", () => {
    let state = reduceCommandPaletteSearchState(createCommandPaletteSearchState("old"), {
      type: "push",
      view: picker,
    });
    state = reduceCommandPaletteSearchState(state, { type: "reset", query: "fresh" });
    state = reduceCommandPaletteSearchState(state, { type: "back" });
    expect(state.query).toBe("fresh");
    expect(state.views).toHaveLength(0);
  });
});

describe("returning from file and content search", () => {
  const root: CommandPaletteUiState = { open: true, mode: "command", openIntent: null };
  const query = "https://github.com/acme/web/pull/7";
  const context = {
    query,
    linkedThreadSearch: {
      kind: "search" as const,
      query,
      linkedThreads: {
        environmentId: EnvironmentId.make("remote"),
        threads: [
          {
            id: ThreadId.make("linked-thread"),
            projectId: ProjectId.make("project"),
            title: "Completed work",
            archivedAt: "2026-09-01T00:00:00.000Z",
          },
        ],
      },
    },
  };

  it.each(["files", "content"] as const)(
    "Escape from %s restores the query and linked-thread results",
    (mode) => {
      const child = reduceCommandPaletteUiState(root, { _tag: "OpenChildSearch", mode, context });
      expect(child.mode).toBe(mode);
      const returned = reduceCommandPaletteUiState(child, { _tag: "BackToCommand" });
      expect(returned).toEqual({ ...root, restoredSearch: context });
      expect(reduceCommandPaletteUiState(returned, { _tag: "BackToCommand" })).toEqual(returned);
    },
  );

  it("closing a child search discards its return context before reopening", () => {
    const child: CommandPaletteUiState = { ...root, mode: "files", parentSearch: context };
    const closed = reduceCommandPaletteUiState(child, { _tag: "SetOpen", open: false });
    expect(closed).toEqual({ open: false, mode: "files", openIntent: null });
    expect(reduceCommandPaletteUiState(closed, { _tag: "BackToCommand" })).toEqual(closed);
    expect(reduceCommandPaletteUiState(closed, { _tag: "SetOpen", open: true })).toEqual(root);
  });

  it("a fresh overlay shortcut has no parent search to return to", () => {
    const child = reduceCommandPaletteUiState(root, {
      _tag: "OpenChildSearch",
      mode: "files",
      context,
    });
    const fresh = reduceCommandPaletteUiState(child, { _tag: "ToggleMode", mode: "content" });
    expect(fresh).toEqual({ open: true, mode: "content", openIntent: null });
    expect(reduceCommandPaletteUiState(fresh, { _tag: "BackToCommand" })).toEqual(root);
  });

  it("a direct search intent replaces restored query and linked-thread context", () => {
    const child = reduceCommandPaletteUiState(root, {
      _tag: "OpenChildSearch",
      mode: "content",
      context,
    });
    const returned = reduceCommandPaletteUiState(child, { _tag: "BackToCommand" });
    expect(reduceCommandPaletteUiState(returned, { _tag: "OpenSearch", query: "fresh" })).toEqual({
      ...root,
      openIntent: { kind: "search", query: "fresh" },
    });
  });
});

describe("chat search parity between the palette and the sidebar", () => {
  const PROJECT_TITLE = "Alpha";
  const threads = [
    makeThread({ id: ThreadId.make("t-fix"), title: "Fix auth bug" }),
    makeThread({ id: ThreadId.make("t-login"), title: "Login page", branch: "feature/auth-flow" }),
    makeThread({ id: ThreadId.make("t-legacy"), title: "Legacy auth bug" }),
    makeThread({ id: ThreadId.make("t-notes"), title: "Notes" }),
    makeThread({ id: ThreadId.make("zeb-123"), title: "Zebra" }),
  ];
  // The server finds the "Notes" chat by its message text, but only for this search.
  const contentSearch = "needle";
  const contentThread = threads[3]!;

  const paletteIds = (query: string) => {
    const items = buildThreadActionItems({
      threads,
      projectTitleById: new Map([[PROJECT_ID, PROJECT_TITLE]]),
      sortOrder: "updated_at",
      icon: null,
      getContentMatch: (thread) =>
        query === contentSearch && thread.id === contentThread.id
          ? { source: "user", snippet: "a needle", query }
          : undefined,
      runThread: async () => undefined,
    });
    const groups = filterCommandPaletteGroups({
      activeGroups: [],
      query,
      isInSubmenu: false,
      projectSearchItems: [],
      threadSearchItems: items,
    });
    return (groups[0]?.items ?? []).map((item) => item.value.replace("thread:", "")).toSorted();
  };
  const sidebarIds = (query: string) =>
    searchSidebarThreads(
      threads,
      query,
      new Set(
        query === contentSearch
          ? [
              threadSearchMatchKey({
                environmentId: contentThread.environmentId,
                threadId: contentThread.id,
              }),
            ]
          : [],
      ),
      () => PROJECT_TITLE,
    )
      .map((thread) => thread.id as string)
      .toSorted();

  it.each([
    ["auth", ["t-fix", "t-legacy", "t-login"]],
    ["bug auth", ["t-fix", "t-legacy"]],
    ['"auth bug"', ["t-fix", "t-legacy"]],
    ['"bug auth"', []],
    ["auth -legacy", ["t-fix", "t-login"]],
    ["feature auth-flow", ["t-login"]],
    ["login alpha", ["t-login"]],
    ["zeb-1", ["zeb-123"]],
    ["needle", ["t-notes"]],
    ["nothing here", []],
  ])("returns the same chats for %s", (query, expected) => {
    expect(paletteIds(query)).toEqual(expected);
    expect(sidebarIds(query)).toEqual(expected);
  });

  it("matches the project name in both", () => {
    expect(paletteIds("alpha")).toHaveLength(threads.length);
    expect(sidebarIds("alpha")).toHaveLength(threads.length);
  });
});
