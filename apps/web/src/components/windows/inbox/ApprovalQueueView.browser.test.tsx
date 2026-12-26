import "~/index.css";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("~/hooks/useUrlState");
import { page } from "vite-plus/test/browser";

import { act, render } from "../../../../test/render";

const mocks = vi.hoisted(() => ({
  respondToApproval: vi.fn(async () => ({ _tag: "Success" })),
  respondToUserInput: vi.fn(async () => ({ _tag: "Success" })),
  respondSpawn: vi.fn(async () => ({ _tag: "Success" })),
  shells: [] as unknown[],
  spawns: [] as unknown[],
  events: [] as unknown[],
}));

vi.mock("./useInboxFeed", () => ({
  useInboxFeed: () => ({ environmentId: "env", events: mocks.events }),
}));
vi.mock(import("~/hooks/useNowMinute"), async (original) => ({
  ...(await original()),
  useNowMinute: () => "2026-12-18T10:30",
}));
vi.mock(import("~/state/entities"), async (original) => ({
  ...(await original()),
  useThreadShells: (() => mocks.shells) as never,
  useThreadProjection: ((ref: { threadId: string } | null) =>
    ref ? { projection: { id: ref.threadId } } : null) as never,
}));
vi.mock(import("~/state/query"), async (original) => ({
  ...(await original()),
  useEnvironmentQuery: () => ({ data: mocks.spawns }) as never,
}));
vi.mock(import("~/state/threads"), async (original) => {
  const module = await original();
  return {
    ...module,
    threadEnvironment: {
      ...module.threadEnvironment,
      respondToApproval: "approval",
      respondToUserInput: "input",
    } as never,
  };
});
vi.mock(import("~/state/use-atom-command"), async (original) => ({
  ...(await original()),
  useAtomCommand: () => mocks.respondSpawn as never,
}));
vi.mock(import("~/state/use-orchestration-command"), async (original) => ({
  ...(await original()),
  useOrchestrationCommand: ((command: string) =>
    command === "approval" ? mocks.respondToApproval : mocks.respondToUserInput) as never,
}));
vi.mock(import("@t3tools/client-runtime/state/thread-requests"), async (original) => ({
  ...(await original()),
  derivePendingThreadRequests: ((projection: { id: string }) =>
    projection.id === "t1"
      ? {
          approvals: [
            {
              requestId: "r1",
              requestKind: "command",
              detail: "pnpm test",
              responseCapability: "live",
            },
          ],
          userInputs: [],
        }
      : {
          approvals: [],
          userInputs: [
            {
              requestId: "q1",
              responseCapability: "live",
              questions: [
                {
                  id: "qa",
                  header: "Pick one",
                  question: "Which branch?",
                  options: [{ label: "Alpha" }, { label: "Beta" }],
                },
              ],
            },
          ],
        }) as never,
}));

import { ApprovalQueueView } from "./ApprovalQueueView";

const shell = (id: string, over: Record<string, unknown>) => ({
  id,
  environmentId: "env",
  title: `Chat ${id}`,
  archivedAt: null,
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  updatedAt: "2026-12-18T10:10:00.000Z",
  ...over,
});

const feedEvent = (id: string, over: Record<string, unknown>) => ({
  id,
  level: "needs_you",
  title: id,
  ts: "2026-12-18T10:05:00.000Z",
  firstTs: "2026-12-18T10:05:00.000Z",
  count: 1,
  actor: { name: "agent" },
  mergedRead: false,
  mergedIds: [id],
  ...over,
});

function populate() {
  mocks.shells = [
    shell("t1", { hasPendingApprovals: true }),
    shell("t2", { hasPendingUserInput: true, updatedAt: "2026-12-18T10:08:00.000Z" }),
  ];
  mocks.spawns = [
    {
      id: "s1",
      threadId: "t9",
      threadTitle: "Spawn chat",
      subagent: "researcher",
      model: "claude-opus-5-5",
      account: "main",
      reason: "Read the docs",
      filesInScope: [],
      requestedAt: "2026-12-18T10:20:00.000Z",
    },
  ];
  mocks.events = [
    feedEvent("ef", {
      type: "agent.failed",
      level: "failed",
      title: "Build failed",
      body: "Exit 1",
    }),
    feedEvent("er", { type: "agent.finished", title: "Review ready", body: "All done" }),
  ];
}

/** Resets the mocks for one test: `using _queue = queueState(populated)`. */
function queueState(populated: boolean): Disposable {
  vi.clearAllMocks();
  if (populated) populate();
  else {
    mocks.shells = [];
    mocks.spawns = [];
    mocks.events = [];
  }
  return {
    [Symbol.dispose]() {
      document.documentElement.classList.remove("dark");
      vi.restoreAllMocks();
    },
  };
}

function mount() {
  const container = document.createElement("div");
  container.style.height = "100vh";
  container.style.padding = "1rem";
  return render(<ApprovalQueueView />, { container });
}

const press = (key: string) =>
  act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })));
const buttons = (root: HTMLElement) => [...root.querySelectorAll("button")];
const byText = (root: HTMLElement, text: string) =>
  buttons(root).find((entry) => entry.textContent?.trim().startsWith(text));
const click = (element: HTMLElement | undefined) => act(() => element!.click());
const rowIds = (root: HTMLElement) =>
  [...root.querySelectorAll("[data-queue-id]")].map((row) => row.getAttribute("data-queue-id"));
const currentRow = (root: HTMLElement) =>
  root.querySelector("[data-queue-id][aria-current]")?.getAttribute("data-queue-id");

function srgb(color: string): [number, number, number] {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d")!;
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}
function luminance([r, g, b]: [number, number, number]): number {
  const [lr = 0, lg = 0, lb = 0] = [r, g, b].map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}
function contrast(chip: Element): number {
  const style = getComputedStyle(chip);
  const [a, b] = [luminance(srgb(style.color)), luminance(srgb(style.backgroundColor))];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe("ApprovalQueueView on desktop", () => {
  it("shows every kind, moves with J K, skips, approves, denies and answers", async () => {
    using _queue = queueState(true);
    const errors = vi.spyOn(console, "error");
    await page.viewport(1440, 900);
    await using screen = await mount();
    const root = screen.container;

    expect(byText(root, "All")?.textContent).toBe("All5");
    expect(byText(root, "Approvals")?.textContent).toBe("Approvals2");
    expect(byText(root, "Questions")?.textContent).toBe("Questions1");
    expect(byText(root, "Review")?.textContent).toBe("Review1");
    expect(byText(root, "Failed")?.textContent).toBe("Failed1");
    expect(root.querySelector('section[aria-label="Peek"]')).not.toBeNull();

    // Approvals first (newest first), then the question, the failure and the review.
    expect(rowIds(root)).toEqual([
      "spawn:s1",
      "thread:t1:approval",
      "thread:t2:question",
      "feed:ef",
      "feed:er",
    ]);
    expect(currentRow(root)).toBe("spawn:s1");

    await press("j");
    expect(currentRow(root)).toBe("thread:t1:approval");
    await press("k");
    expect(currentRow(root)).toBe("spawn:s1");

    // S moves the first item to the end of the order and selects the next one.
    await press("s");
    expect(rowIds(root)?.at(-1)).toBe("spawn:s1");
    expect(currentRow(root)).toBe("thread:t1:approval");

    await press("a");
    expect(mocks.respondToApproval).toHaveBeenCalledExactlyOnceWith({
      environmentId: "env",
      input: { threadId: "t1", requestId: "r1", decision: "accept" },
    });
    await expect.poll(() => root.textContent).toContain("Approved Run shell command");

    await click(root.querySelector<HTMLElement>('[data-queue-id="spawn:s1"]') ?? undefined);
    await click(byText(root, "Deny"));
    expect(mocks.respondSpawn).toHaveBeenCalledExactlyOnceWith({
      environmentId: "env",
      input: { id: "s1", decision: { kind: "deny" } },
    });

    await click(
      root.querySelector<HTMLElement>('[data-queue-id="thread:t2:question"]') ?? undefined,
    );
    expect(byText(root, "Send answer")?.hasAttribute("disabled")).toBe(true);
    await click(byText(root, "Beta"));
    await click(byText(root, "Send answer"));
    expect(mocks.respondToUserInput).toHaveBeenCalledExactlyOnceWith({
      environmentId: "env",
      input: { threadId: "t2", requestId: "q1", answers: { qa: "Beta" } },
    });
    await expect.poll(() => root.textContent).toContain("Answered Pick one");
    expect(root.querySelector('section[aria-label="Cleared today"]')?.textContent).toContain("3");
    expect(errors).not.toHaveBeenCalled();
  });

  it.each(["light", "dark"])("keeps every kind chip at 4.5:1 or better in %s", async (mode) => {
    using _queue = queueState(true);
    document.documentElement.classList.toggle("dark", mode === "dark");
    await page.viewport(1440, 900);
    await using screen = await mount();
    const chips = [...screen.container.querySelectorAll("[data-queue-id] span.inline-flex")].filter(
      (entry) => ["Approval", "Question", "Review", "Failed"].includes(entry.textContent ?? ""),
    );
    expect(chips).toHaveLength(5);
    const ratios = chips.map((chip) => [chip.textContent, contrast(chip)] as const);
    for (const [, ratio] of ratios)
      expect(ratio, `${mode} chip contrast ${JSON.stringify(ratios)}`).toBeGreaterThanOrEqual(4.5);
  });
});

describe("ApprovalQueueView on a phone", () => {
  it("fits 390 px with 44 px tap targets on every card", async () => {
    using _queue = queueState(true);
    await page.viewport(390, 844);
    await using screen = await mount();
    const root = screen.container;

    expect(root.querySelector('[role="group"][aria-label="Queue"]')).not.toBeNull();
    expect(byText(root, "Skip")).toBeDefined();
    for (const tile of root.querySelectorAll('[role="group"][aria-label="Queue"] button')) {
      await click(tile as HTMLElement);
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
      const bar = byText(root, "Skip")!.parentElement!;
      expect(bar.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight);
      for (const entry of buttons(root)) {
        expect(
          entry.getBoundingClientRect().height,
          entry.textContent ?? "",
        ).toBeGreaterThanOrEqual(44);
      }
    }
  });

  it("shows a calm empty state for a new user", async () => {
    using _queue = queueState(false);
    await page.viewport(390, 844);
    await using screen = await mount();
    expect(screen.container.textContent).toContain("Nothing is waiting for you");
    expect(
      byText(screen.container, "Open Chat")!.getBoundingClientRect().height,
    ).toBeGreaterThanOrEqual(44);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  });
});
