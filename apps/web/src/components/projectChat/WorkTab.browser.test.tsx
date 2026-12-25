import "~/index.css";

import { EnvironmentId, ProjectId, ThreadId, type ScopedThreadRef } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";

const state = vi.hoisted(() => ({
  board: null as unknown,
  error: null as string | null,
  refresh: vi.fn(),
  subagents: [] as unknown[],
  asking: [] as unknown[],
  request: null as { id: string; prompt: string } | null,
  respond: vi.fn(),
  navigate: vi.fn(),
  shells: [] as unknown[],
  costs: null as unknown,
  costIds: [] as string[],
}));

vi.mock(import("@tanstack/react-router"), async (original) => ({
  ...(await original()),
  useNavigate: (() => state.navigate) as never,
}));
vi.mock(import("~/state/entities"), async (original) => ({
  ...(await original()),
  useThreadShellsForProjectRefs: (() => state.shells) as never,
  useChildThreadInputs: (() => state.asking) as never,
  useThreadShell: (() => null) as never,
  useThreadRefs: (() => []) as never,
  useProject: (() => null) as never,
  useThreadProjection: ((ref: ScopedThreadRef | null) =>
    ref === null
      ? null
      : ref.threadId === "main"
        ? { projection: { subagents: state.subagents } }
        : {
            projection: {
              runtimeRequests: state.request
                ? [
                    {
                      id: state.request.id,
                      kind: "command",
                      status: "pending",
                      createdAt: NOW,
                      responseCapability: { type: "live" },
                    },
                  ]
                : [],
              turnItems: state.request
                ? [
                    {
                      type: "approval_request",
                      requestId: state.request.id,
                      ordinal: 1,
                      prompt: state.request.prompt,
                    },
                  ]
                : [],
            },
          }) as never,
}));
vi.mock(import("~/state/environments"), async (original) => ({
  ...(await original()),
  usePrimaryEnvironmentId: (() => "env") as never,
}));
vi.mock("~/components/workspace/useActiveAiosWorkspace", () => ({
  useActiveAiosWorkspace: () => ({ scope: {}, scopeReady: true }),
}));
vi.mock(import("~/state/query"), async (original) => ({
  ...(await original()),
  useEnvironmentQuery: (() => ({
    data: state.board,
    error: state.error,
    refresh: state.refresh,
  })) as never,
}));
vi.mock("~/state/threadCosts", () => ({
  useRefreshOnChange: () => {},
  useThreadCosts: (_env: unknown, ids: string[]) => {
    const result = state.costs as { threads: { threadId: string }[] } | null;
    state.costIds = ids;
    return {
      result,
      costOf: (id: string) => result?.threads.find((cost) => cost.threadId === id),
      refresh: () => {},
    };
  },
}));
vi.mock("~/lib/openPullRequestLink", () => ({ usePullRequestPreviewTarget: () => null }));
vi.mock("~/state/use-orchestration-command", () => ({
  useOrchestrationCommand: () => state.respond,
}));
vi.mock("~/state/use-atom-command", () => ({ useAtomCommand: () => vi.fn() }));

import { HelperRowExtras } from "./HelperRowExtras";
import { WorkTab } from "./WorkTab";

const NOW = DateTime.makeUnsafe(Date.now() - 192_000);
const ref = { environmentId: EnvironmentId.make("env"), threadId: ThreadId.make("main") };
const card = (
  id: string,
  title: string,
  status: string,
  stop: string,
  threadIds: string[] = [],
) => ({
  id,
  title,
  status,
  description: `## Stopping point\n\n${stop}\n`,
  claimedAgent: null,
  threadIds,
  projectId: "project",
});
const helper = (id: string, title: string, model: string, effort: string, status = "running") => ({
  id: `node-${id}`,
  childThreadId: id,
  title,
  status,
  model,
  modelSelection: {
    instanceId: "claude",
    model,
    options: effort ? [{ id: "effort", value: effort }] : [],
  },
  prompt: "",
  result: null,
  origin: "app_owned",
  startedAt: NOW,
  completedAt: status === "running" ? null : DateTime.makeUnsafe(Date.now()),
  updatedAt: NOW,
});
const ask = (id: string, title: string) => ({
  id,
  title,
  modelSelection: { instanceId: "claude", model: "claude-sonnet-5-6" },
  runtime: { status: "running" },
  hasPendingApprovals: true,
  hasPendingUserInput: false,
  pullRequests: [],
});
const priced = (threadId: string, usd: number | null, partial = false) => ({
  threadId,
  own: { usd, partial },
  withHelpers: { usd, partial },
});
const pullRequest = (number: number, state: "open" | "merged") => ({
  host: "github.com",
  repository: "acme/app",
  number,
  url: `https://github.com/acme/app/pull/${number}`,
  source: "agent",
  linkedAt: "2026-12-22T08:00:00.000Z",
  stack: null,
  snapshot: { state, isDraft: false, title: `Change ${number}` },
});
const shell = (id: string, pullRequests: unknown[]) => ({
  id,
  title: id,
  modelSelection: { instanceId: "claude", model: "claude-haiku-5-5" },
  runtime: null,
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  pullRequests,
});
const board = (tasks: unknown[]) => ({
  projects: [{ slug: "app", projectId: "project" }],
  tasks,
});

const mount = (width: number, height = 800) =>
  render(
    <div data-testid="panel" className="bg-background text-foreground" style={{ width, height }}>
      <WorkTab threadRef={ref} projectId={ProjectId.make("project")} />
    </div>,
  );

const reset = () => {
  document.documentElement.classList.add("dark");
  state.error = null;
  state.navigate.mockReset();
  state.respond.mockReset().mockResolvedValue({ _tag: "Success" });
  state.shells = [shell("h2", [pullRequest(71, "open"), pullRequest(68, "merged")])];
  state.costs = {
    threads: [
      { ...priced("main", 0.4), withHelpers: { usd: 1.24, partial: true } },
      priced("h1", 0.31),
      priced("h2", 0.002),
      priced("h3", 0.53, true),
      priced("h4", null),
    ],
    total: { usd: 1.24, partial: true },
  };
  state.request = { id: "request-1", prompt: "vp test run apps/web/src/components/settings" };
  state.asking = [ask("h1", "Fix the settings page title")];
  state.subagents = [
    helper("h1", "Fix the settings page title", "claude-sonnet-5-6", "low"),
    helper("h2", "Shorten the backup error", "claude-haiku-5-5", "", "completed"),
    helper("h3", "Measure usage page load", "claude-opus-5-6", "medium"),
    helper("h4", "Read the query plans", "claude-haiku-5-5", ""),
  ];
  state.board = board([
    card(
      "c1",
      "Fix the settings page title",
      "in_progress",
      "Title is changed. The settings tests are next.",
      ["h1"],
    ),
    card(
      "c2",
      "Shorten the backup error message",
      "review",
      "New text is in the pull request. Read it once.",
      ["h2"],
    ),
    card(
      "c3",
      "Find why the usage page loads slowly",
      "in_progress",
      "Measured the first load. Two slow queries found.",
      ["h3", "h4"],
    ),
    card("c4", "Rename the export button", "in_progress", "Name is picked."),
    card("c5", "Sort the skills list by last use", "done", ""),
  ]);
};

const headings = (container: HTMLElement) =>
  [...container.querySelectorAll("h3")].map((heading) => heading.textContent);

describe("WorkTab", () => {
  it("lists the cards under their groups, Waiting on you first", async () => {
    reset();
    await page.viewport(1280, 800);
    await using screen = await mount(440);
    await expect.element(screen.getByRole("button", { name: "Answer in chat" })).toBeVisible();
    expect(headings(screen.container)).toEqual([
      "Waiting on you1",
      "Ready for review1",
      "Working1",
      "Idle1",
      "Done1",
    ]);
    await expect.element(screen.getByText("Measure usage page load")).toBeVisible();
    await expect
      .element(screen.getByText("Sort the skills list by last use"))
      .not.toBeInTheDocument();
    await screen.getByRole("button", { name: /^Done/ }).click();
    await expect.element(screen.getByText("Sort the skills list by last use")).toBeVisible();
  });

  it("shows state, model, cost and pull requests for each helper, and a total that adds up", async () => {
    reset();
    await page.viewport(1280, 800);
    await using screen = await mount(440);
    const text = (value: string) => screen.getByText(value, { exact: true });
    await expect.element(text("Not running · Claude Haiku 5.5 · under $0.01")).toBeVisible();
    await expect.element(text("Working · Claude Opus 5.6 · Medium · at least $0.53")).toBeVisible();
    // A helper with no price yet shows no cost, never $0.00.
    await expect.element(text("Working · Claude Haiku 5.5")).toBeVisible();
    await expect
      .element(screen.getByRole("link", { name: "Pull request 71, Open" }))
      .toHaveAttribute("href", "https://github.com/acme/app/pull/71");
    await expect
      .element(screen.getByRole("link", { name: "Pull request 68, Merged" }))
      .toBeVisible();
    // The chat brings its own helpers, so the request names only the chat.
    expect(state.costIds).toEqual(["main"]);

    await screen.getByRole("button", { name: "Cost at least $1.24" }).click();
    await expect.element(screen.getByRole("definition").nth(0)).toHaveTextContent("at least $1.24");
    await expect.element(screen.getByRole("definition").nth(1)).toHaveTextContent("about $0.40");
    await expect.element(screen.getByRole("definition").nth(2)).toHaveTextContent("at least $0.84");
    // Most expensive first, and a row opens its chat.
    const rows = screen.getByRole("listitem").getByRole("button");
    await expect.element(rows.nth(0).getByText("at least $0.53")).toBeVisible();
    await rows.nth(0).click();
    expect(state.navigate).toHaveBeenCalledOnce();
  });

  it("says so when a server cannot price chats", async () => {
    reset();
    state.costs = null;
    await using screen = await mount(440);
    await expect.element(screen.getByText("Measure usage page load")).toBeVisible();
    await screen.getByRole("button", { name: "Cost" }).click();
    await expect.element(screen.getByText("No cost yet")).toBeVisible();
  });

  it("shows the request's one card in the chat, or opens the helper when it is not there", async () => {
    reset();
    await page.viewport(1280, 800);
    await using screen = await mount(440);
    const button = screen.getByRole("button", { name: "Answer in chat" });
    await button.click();
    expect(state.navigate).toHaveBeenCalledOnce();
    const card = document.createElement("div");
    card.dataset.helperAsk = "h1";
    card.scrollIntoView = vi.fn();
    document.body.append(card);
    await button.click();
    card.remove();
    expect(card.scrollIntoView).toHaveBeenCalledOnce();
    expect(state.navigate).toHaveBeenCalledOnce();
  });

  it("fits a 390 px phone: no sideways scroll, controls 44 px or more", async () => {
    reset();
    await page.viewport(390, 844);
    state.request = { id: "request-1", prompt: "unbroken".repeat(60) };
    await using screen = await mount(390, 844);
    await expect.element(screen.getByRole("button", { name: "Answer in chat" })).toBeVisible();
    for (const element of screen.container.querySelectorAll<HTMLElement>("*")) {
      if (getComputedStyle(element).overflowX === "auto") {
        expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
      }
    }
    expect(
      screen.container.querySelector('[data-testid="panel"]')!.scrollWidth,
    ).toBeLessThanOrEqual(390);
    const short = [...screen.container.querySelectorAll("button, a")]
      .map((button) => [button.textContent, button.getBoundingClientRect().height] as const)
      .filter(([, height]) => height < 44);
    expect(short).toEqual([]);
  });

  it("says what failed and retries, and still shows a helper that asks", async () => {
    reset();
    await page.viewport(1280, 800);
    state.board = null;
    state.error = "offline";
    await using screen = await mount(440);
    await screen.getByRole("button", { name: "Try again" }).click();
    expect(state.refresh).toHaveBeenCalled();
    await expect.element(screen.getByRole("button", { name: "Answer in chat" })).toBeVisible();
  });

  it("teaches when there is no work", async () => {
    reset();
    state.board = board([]);
    state.subagents = [];
    state.asking = [];
    await using screen = await mount(440);
    await expect.element(screen.getByText("No work yet")).toBeVisible();
  });

  it("draws only the rows near the view for 200 cards", async () => {
    reset();
    state.board = board(
      Array.from({ length: 200 }, (_, index) =>
        card(`r${index}`, `Review card ${index}`, "review", "Read it once."),
      ),
    );
    await using screen = await mount(440);
    await expect.element(screen.getByText("Review card 0", { exact: true })).toBeVisible();
    expect(screen.container.querySelectorAll("button").length).toBeLessThan(60);
  });
});

describe("HelperRowExtras", () => {
  it("opens the brief under the helper's row", async () => {
    await using screen = await render(
      <HelperRowExtras title="Fix the settings page title" brief="Goal: fix the typo.">
        <span>row</span>
      </HelperRowExtras>,
    );
    await expect.element(screen.getByText("Goal: fix the typo.")).not.toBeInTheDocument();
    await screen.getByRole("button", { name: "Brief for Fix the settings page title" }).click();
    await expect.element(screen.getByText("Goal: fix the typo.")).toBeVisible();
  });
});
