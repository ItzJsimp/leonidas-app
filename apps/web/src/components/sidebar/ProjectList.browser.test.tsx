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
    onOpenProject: vi.fn(),
    onProjectMenu: vi.fn(),
    onRenameProject: vi.fn(),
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
        <ProjectList {...list} loading={false} actions={actions} {...over} />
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

  it("lists projects only, because the full chat list sits under it", async () => {
    const { ui } = setup(THREADS);
    await using _screen = await render(ui);
    await expect.element(page.getByRole("region", { name: "Projects" })).toBeVisible();
    expect(page.getByRole("region", { name: "Chats" }).query()).toBeNull();
    expect(page.getByText("Plan a weekend trip").query()).toBeNull();
    expect(page.getByRole("button", { name: "Show more" }).query()).toBeNull();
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
