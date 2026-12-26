import "../../index.css";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { ProjectList } from "./ProjectList";
import { buildProjectList } from "./projectList.logic";

vi.mock("../ProjectFavicon", () => ({ ProjectFavicon: () => null }));

const NOW = Date.now();
const at = new Date(NOW - 60_000).toISOString();
const shell = (id: string, title: string, over: Record<string, unknown> = {}) =>
  ({
    id,
    environmentId: "env",
    projectId: "bakery",
    title,
    archivedAt: null,
    updatedAt: at,
    lastActivityAt: at,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: id },
    modelSelection: { instanceId: "claude", model: "claude-sonnet-5-6" },
    runtime: null,
    pullRequests: [],
    ...over,
  }) as unknown as EnvironmentThreadShell;
const helper = { parentThreadId: "main", relationshipToParent: "subagent", rootThreadId: "main" };

const group = {
  projectKey: "bakery",
  displayName: "Corner Bakery site",
  environmentId: "env",
  id: "bakery",
  memberProjects: [{ environmentId: "env", id: "bakery" }],
} as unknown as SidebarProjectSnapshot;

function setup(
  threads: EnvironmentThreadShell[],
  over: Partial<ComponentProps<typeof ProjectList>> = {},
) {
  const actions = {
    activeThreadKey: "env:main",
    onOpenChat: vi.fn(),
    onChatMenu: vi.fn(),
    onOpenProject: vi.fn(),
    onProjectMenu: vi.fn(),
    onRenameProject: vi.fn(),
    lastVisitedAt: () => new Date(NOW).toISOString(),
    describe: () => ({ project: "No project", account: "Work account" }),
    renamingKey: null,
    onRename: vi.fn(),
    onCancelRename: vi.fn(),
  };
  const list = buildProjectList({
    groups: threads.length === 0 ? [] : [group],
    threads,
    projectChatOn: () => true,
    isAway: () => false,
    now: NOW,
  });
  return {
    actions,
    ui: (
      <div style={{ width: 248 }}>
        <ProjectList
          {...list}
          loading={false}
          hasOtherChats={false}
          onShowAllChats={() => {}}
          actions={actions}
          {...over}
        />
      </div>
    ),
  };
}

const THREADS = [
  shell("main", "Project chat", { projectChat: true }),
  shell("fix", "Fix the pickup total", { lineage: helper, hasPendingApprovals: true }),
  shell("mine", "Try a warmer color set"),
  shell("trip", "Plan a weekend trip", { projectId: "scratch" }),
];

describe("ProjectList", () => {
  it("shows a project as its name and a needs-you mark, and opens it", async () => {
    const { actions, ui } = setup(THREADS);
    await using _screen = await render(ui);
    const row = page.getByRole("button", { name: "Corner Bakery site Needs you" });
    await expect.element(row).toHaveAttribute("aria-current", "page");
    // What runs inside the project shows in the project, not here.
    expect(page.getByText("Fix the pickup total").query()).toBeNull();
    expect(page.getByText("Try a warmer color set").query()).toBeNull();
    await row.click();
    expect(actions.onOpenProject).toHaveBeenCalledOnce();
  });

  it("lists the newest chats with state and time, by click and by key", async () => {
    const done = { latestRun: { status: "completed", completedAt: at } };
    const { actions, ui } = setup(
      [
        shell("unread", "Plan a weekend trip", { projectId: "scratch", ...done }),
        shell("run", "Rename my photo files", {
          projectId: "scratch",
          runtime: { status: "running" },
        }),
      ],
      {},
    );
    await using _screen = await render(ui);
    const row = page.getByRole("button", { name: /^Rename my photo files Working/ });
    await row.hover();
    await expect.element(page.getByText("Work account")).toBeVisible();
    await row.click();
    (row.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    expect(actions.onOpenChat).toHaveBeenCalledTimes(2);
    await expect
      .element(page.getByRole("button", { name: /^Plan a weekend trip Done/ }))
      .toBeVisible();
  });

  it("shows four chats, then leads to the full list", async () => {
    const onShowAllChats = vi.fn();
    const many = Array.from({ length: 6 }, (_, n) =>
      shell(`c${n}`, `Chat number ${n}`, { projectId: "scratch" }),
    );
    await using _screen = await render(setup(many, { onShowAllChats }).ui);
    await expect.element(page.getByRole("region", { name: "Chats" })).toBeVisible();
    expect(page.getByText(/^Chat number/).elements()).toHaveLength(4);
    await page.getByRole("button", { name: "Show more" }).click();
    expect(onShowAllChats).toHaveBeenCalledOnce();
  });

  it("keeps the way to the full list when every chat sits inside a project", async () => {
    await using _screen = await render(
      setup([shell("main", "Project chat", { projectChat: true })], { hasOtherChats: true }).ui,
    );
    await expect.element(page.getByRole("button", { name: "Show more" })).toBeVisible();
  });

  it("saves a rename once, although Enter also takes the field away", async () => {
    const { actions, ui } = setup(THREADS);
    await using screen = await render(ui);
    await screen.rerender(setup(THREADS, { actions: { ...actions, renamingKey: "env:trip" } }).ui);
    await page.getByRole("textbox", { name: "Chat title" }).fill("Trip to the coast");
    await userEvent.keyboard("{Enter}");
    expect(actions.onRename).toHaveBeenCalledOnce();
    expect(actions.onRename.mock.calls[0]!.slice(1)).toEqual([
      "Trip to the coast",
      "Plan a weekend trip",
    ]);
  });

  it("opens the project menu on a right click and renames the project in its row", async () => {
    const { actions, ui } = setup(THREADS);
    await using _screen = await render(ui);
    const row = page.getByRole("button", { name: /^Corner Bakery site/ });
    await row.click({ button: "right" });
    expect(actions.onOpenProject).not.toHaveBeenCalled();
    expect(actions.onProjectMenu).toHaveBeenCalledOnce();
    const [menuGroup, , startRename] = actions.onProjectMenu.mock.calls[0]!;
    expect(menuGroup).toBe(group);

    startRename();
    const name = page.getByRole("textbox", { name: "Project name" });
    await expect.element(name).toHaveValue("Corner Bakery site");
    await userEvent.keyboard("{Escape}");
    await expect.element(row).toBeVisible();
    expect(actions.onRenameProject).not.toHaveBeenCalled();

    startRename();
    await name.fill("Bakery website");
    await userEvent.keyboard("{Enter}");
    await expect.element(row).toBeVisible();
    expect(actions.onRenameProject).toHaveBeenCalledExactlyOnceWith(group, "Bakery website");
  });

  it("shows no empty headings, and a skeleton only while nothing has arrived", async () => {
    await using screen = await render(setup([]).ui);
    expect(page.getByRole("heading").elements()).toHaveLength(0);
    await screen.rerender(setup([], { loading: true }).ui);
    await expect.element(page.getByRole("status")).toBeVisible();
    await screen.rerender(setup(THREADS, { loading: true }).ui);
    await expect.element(page.getByText("Corner Bakery site")).toBeVisible();
  });
});
