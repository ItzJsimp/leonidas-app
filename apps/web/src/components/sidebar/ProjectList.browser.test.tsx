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
    onNewChat: vi.fn(),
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
      <div style={{ width: 272 }}>
        <ProjectList {...list} openByKey={{}} onOpenChange={() => {}} actions={actions} {...over} />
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
  it("shows what waits, opens a helper by click and by key, and opens the project", async () => {
    const { actions, ui } = setup(THREADS);
    await using _screen = await render(ui);
    await expect.element(page.getByText("1 waiting on you")).toBeVisible();
    const row = page.getByRole("button", { name: "Fix the pickup total, waiting on you" });
    await row.click();
    (row.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    expect(actions.onOpenChat).toHaveBeenCalledTimes(2);
    await page.getByRole("button", { name: /^Corner Bakery site/ }).click();
    expect(actions.onOpenProject).toHaveBeenCalledOnce();
  });

  it("keeps my chats folded beside a Project chat, with their own new chat button", async () => {
    const { actions, ui } = setup(THREADS);
    await using _screen = await render(ui);
    await expect.element(page.getByText("Plan a weekend trip")).toBeVisible();
    expect(page.getByText("Try a warmer color set").query()).toBeNull();
    await page.getByRole("button", { name: "My chats 1" }).click();
    await expect.element(page.getByText("Try a warmer color set")).toBeVisible();
    await page.getByRole("button", { name: "New chat in Corner Bakery site" }).click();
    expect(actions.onNewChat).toHaveBeenCalledOnce();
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

  it("says when there are no projects", async () => {
    await using _screen = await render(setup([]).ui);
    await expect.element(page.getByText("No projects yet")).toBeVisible();
  });
});
