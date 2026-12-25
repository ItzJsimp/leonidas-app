import "../../../index.css";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../../test/render";
import type { SidebarProjectSnapshot } from "../../../sidebarProjectGrouping";
import { Button } from "../../ui/button";
import { ProjectListPage } from "./ProjectListPage";
import type { ProjectGroups } from "./useProjectGroups";

const data = vi.hoisted(() => ({
  list: null as ProjectGroups | null,
  newThread: vi.fn(),
}));
vi.mock("./useProjectGroups", () => ({ useProjectGroups: () => data.list }));
vi.mock("~/components/ProjectFavicon", () => ({
  ProjectFavicon: (props: { className: string }) => <span className={props.className}>🥐</span>,
}));
vi.mock("~/hooks/useHandleNewThread", () => ({ useNewThreadHandler: () => data.newThread }));
vi.mock(import("~/state/entities"), async (original) => ({
  ...(await original()),
  useServerConfigs: () => new Map([["env", { settings: { projectChatEnabled: true } }]]) as never,
}));

const group = (id: string, displayName: string) =>
  ({
    projectKey: id,
    displayName,
    environmentId: "env",
    id,
    memberProjects: [{ environmentId: "env", id }],
  }) as unknown as SidebarProjectSnapshot;
const chat = (project: string, minutesAgo: number, over: Record<string, unknown> = {}) => {
  const id = `${project}-main`;
  const at = new Date(Date.now() - minutesAgo * 60_000).toISOString();
  return {
    id,
    environmentId: "env",
    projectId: project,
    title: id,
    projectChat: true,
    archivedAt: null,
    settledOverride: null,
    snoozedUntil: null,
    snoozedAt: null,
    updatedAt: at,
    lastActivityAt: at,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: id },
    modelSelection: { instanceId: "claude", model: "claude-sonnet-5-6" },
    runtime: null,
    pullRequests: [],
    ...over,
  } as unknown as EnvironmentThreadShell;
};
const FOUR: ProjectGroups = {
  groups: [
    group("study", "Study planner"),
    group("trail", "Trail Finder app"),
    group("podcast", "Podcast notes"),
    group("bakery", "Corner Bakery site"),
  ],
  threads: [
    chat("trail", 4, { runtime: { status: "running" } }),
    chat("podcast", 150, {
      pullRequests: [{ number: 7, url: "https://example.com/7", snapshot: { state: "open" } }],
    }),
    chat("bakery", 600, { hasPendingApprovals: true }),
  ],
};
const actions = (
  <Button size="xs" key="new">
    New project
  </Button>
);
const rowNames = () =>
  page
    .getByRole("listitem")
    .elements()
    .map((row) => row.textContent);

async function open(list: ProjectGroups | null = FOUR, width = 1440) {
  data.list = list;
  data.newThread.mockReset();
  await page.viewport(width, 900);
  return render(<ProjectListPage actions={actions} />);
}

describe("ProjectListPage", () => {
  it("puts a project that waits on the user first, then the newest activity", async () => {
    await using _screen = await open();
    await expect.element(page.getByRole("button", { name: /^.*Corner Bakery site/ })).toBeVisible();
    expect(rowNames().map((text) => /Bakery|Trail|Podcast|Study/.exec(text ?? "")?.[0])).toEqual([
      "Bakery",
      "Trail",
      "Podcast",
      "Study",
    ]);
    expect(rowNames()[0]).toContain("1 waiting on you");
    // Nothing runs there, so nothing is said about it.
    expect(rowNames()[3]).toBe("🥐Study planner");
    await expect.element(page.getByRole("searchbox")).not.toBeInTheDocument();
    const { classList } = document.documentElement;
    for (const theme of ["light", "dark"]) {
      classList.toggle("dark", theme === "dark");
      await Promise.all(document.getAnimations().map((animation) => animation.finished));
      await page.screenshot({
        path: `../../../../.vitest/project-list/${theme}.png`,
        scale: "device",
      });
    }
    classList.remove("dark");
  });

  it("opens the Project chat, or starts one in a project that has none", async () => {
    await using screen = await open();
    await page.getByRole("button", { name: /Study planner/ }).click();
    expect(data.newThread).toHaveBeenCalledWith({ environmentId: "env", projectId: "study" });
    const go = vi.spyOn(screen.router!, "navigate").mockResolvedValue(undefined);
    await page.getByRole("button", { name: /Trail Finder/ }).click();
    expect(go).toHaveBeenCalledWith(
      expect.objectContaining({ params: { environmentId: "env", threadId: "trail-main" } }),
    );
  });

  it("finds a project in a long list and keeps the text in the address", async () => {
    await using screen = await open({
      groups: Array.from({ length: 30 }, (_, n) => group(`p${n}`, `Project ${n}`)),
      threads: [],
    });
    expect(rowNames()).toHaveLength(20);
    await page.getByRole("button", { name: "Show more" }).click();
    expect(rowNames()).toHaveLength(30);
    await userEvent.type(page.getByRole("searchbox", { name: "Find a project" }), "ject 27");
    await expect.poll(rowNames).toHaveLength(1);
    await expect.poll(() => screen.router!.state.location.search).toEqual({ q: "ject 27" });
    await userEvent.type(page.getByRole("searchbox"), "x");
    await expect.element(page.getByText("No project has this name")).toBeVisible();
  });

  it("offers one way to start when there is no project", async () => {
    await using _screen = await open({ groups: [], threads: [] });
    await expect.element(page.getByText("No projects yet")).toBeVisible();
    expect(page.getByRole("button", { name: "New project" }).elements()).toHaveLength(1);
  });

  it("keeps the height of a row while it loads", async () => {
    await using screen = await open(null);
    const loading = page.getByRole("status", { name: "Loading your projects" });
    const height = () => loading.element().firstElementChild!.getBoundingClientRect().height;
    await expect.element(loading).toBeVisible();
    const before = height();
    data.list = FOUR;
    await screen.rerender(<ProjectListPage actions={actions} />);
    const row = page.getByRole("listitem").first().element();
    expect(row.getBoundingClientRect().height).toBe(before);
  });

  it("fits a phone, with targets of 44 px or more", async () => {
    await using _screen = await open(FOUR, 390);
    await expect.element(page.getByText("1 waiting on you")).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    const targets = page.getByRole("list").element().querySelectorAll("button, a");
    for (const target of targets)
      expect(target.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: "../../../../.vitest/project-list/phone.png", scale: "device" });
  });
});
