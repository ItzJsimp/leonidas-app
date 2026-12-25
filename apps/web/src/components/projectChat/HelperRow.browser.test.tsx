import "~/index.css";

import {
  EnvironmentId,
  ThreadId,
  type OrchestrationV2TurnItem,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";

const state = vi.hoisted(() => ({
  enabled: true,
  asking: [] as unknown[],
  status: "running",
}));

const started = DateTime.makeUnsafe("2026-12-22T08:00:00Z");
const agent = () => ({
  id: "node-1",
  threadId: "main",
  childThreadId: "helper",
  origin: "app_owned",
  driver: "claudeAgent",
  providerInstanceId: "claude",
  title: "Fix the settings page title",
  prompt: "Goal: fix the typo. Done when: the settings tests pass.",
  model: "claude-sonnet-5-6",
  modelSelection: {
    instanceId: "claude",
    model: "claude-sonnet-5-6",
    options: [{ id: "effort", value: "low" }],
  },
  routingReason: "A test can prove this small text change",
  status: state.status,
  result: state.status === "completed" ? "The title is fixed." : null,
  startedAt: started,
  completedAt: state.status === "completed" ? started : null,
  updatedAt: started,
});

vi.mock(import("~/hooks/useSettings"), async (original) => ({
  ...(await original()),
  useEnvironmentSettings: (() => ({
    replyStyle: "leonidas",
    projectChatEnabled: state.enabled,
  })) as never,
}));
vi.mock(import("~/state/entities"), async (original) => ({
  ...(await original()),
  useQuietThreadShell: (() => ({ source: { id: "main", projectChat: true } })) as never,
  useThreadShell: (() => null) as never,
  useProject: (() => null) as never,
  useChildThreadInputs: ((ref: ScopedThreadRef | null) =>
    ref === null ? [] : state.asking) as never,
}));
vi.mock(import("~/state/threads"), async (original) => {
  const actual = await original();
  const { Atom } = await import("effect/reactivity");
  return {
    ...actual,
    environmentThreadDetails: Object.assign(Object.create(actual.environmentThreadDetails), {
      threadAtom: () => Atom.make({ projection: { subagents: [agent()] } }),
    }),
  };
});
vi.mock("~/state/threadCosts", () => ({
  useRefreshOnChange: () => {},
  useThreadCosts: (_env: unknown, ids: string[]) => ({
    result: null,
    costOf: () => (ids.length === 0 ? undefined : { withHelpers: { usd: 0.314, partial: false } }),
    refresh: () => {},
  }),
}));

import { V2LifecycleRow } from "../chat/V2LifecycleRow";

const row = () => (
  <div className="bg-background text-foreground" style={{ width: 640 }}>
    <V2LifecycleRow
      item={
        { ...agent(), type: "subagent", subagentId: "node-1" } as unknown as OrchestrationV2TurnItem
      }
      environmentId={EnvironmentId.make("env")}
      createdAt="2026-12-22T08:00:00Z"
      timestampFormat="locale"
      providerStatuses={[]}
      runs={[]}
      onOpenThread={() => {}}
    />
  </div>
);

it("says on the row that the helper waits, and leaves the answer to the card at the end", async () => {
  state.enabled = true;
  state.status = "running";
  state.asking = [{ id: ThreadId.make("helper"), hasPendingApprovals: true }];
  await using screen = await render(row());
  await expect.element(screen.getByText("Needs your approval")).toBeVisible();
  await expect.element(screen.getByText("Claude Sonnet 5.6 · Low · about $0.31")).toBeVisible();
  await expect
    .element(screen.getByText("Why this model: A test can prove this small text change"))
    .toBeVisible();
  await expect.element(screen.getByRole("button", { name: /^Allow/ })).not.toBeInTheDocument();
});

it("reads Completed once the helper reported, with no request left", async () => {
  state.enabled = true;
  state.status = "completed";
  state.asking = [];
  await using screen = await render(row());
  await expect.element(screen.getByText("The title is fixed.")).toBeVisible();
  await expect.element(screen.getByText("Running")).not.toBeInTheDocument();
});

it("keeps the plain helper row while the switch is off", async () => {
  state.enabled = false;
  state.status = "running";
  state.asking = [{ id: ThreadId.make("helper"), hasPendingApprovals: true }];
  await using screen = await render(row());
  await expect.element(screen.getByText("Running")).toBeVisible();
  expect(screen.container.querySelectorAll("button")).toHaveLength(1);
});
