import "~/index.css";

import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { TaskBar } from "./TaskBar";

vi.mock("./taskBarStore", () => {
  const state = { expanded: false, setExpanded: () => {} };
  return { useTaskBarStore: (select: (value: typeof state) => unknown) => select(state) };
});
vi.mock("~/state/entities", () => ({
  useThreadShells: () => [],
  useThreadProjection: () => null,
  useQuietThreadShell: () => ({ runtime: { status: "running" } }),
}));
vi.mock("~/state/environments", () => ({ usePrimaryEnvironmentId: () => "primary-env" }));
vi.mock("~/components/workspace/useActiveAiosWorkspace", () => ({
  useActiveAiosWorkspace: () => ({ scope: {}, scopeReady: true }),
}));
vi.mock("~/state/taskBoard", () => ({
  taskBoardWorkspaceQuery: () => "board",
  taskBoardCardUpdate: {},
  taskBoardCardCreate: {},
}));
vi.mock("~/state/query", () => ({
  useEnvironmentQuery: () => ({
    data: {
      tasks: [
        {
          id: "gated",
          title: "Gated card",
          status: "in_progress",
          updatedAt: "2026-11-08T10:00:00Z",
          threadIds: ["gated-thread"],
          claimedAgent: null,
          checklist: { done: 1, total: 2 },
          gates: [
            { item: 1, text: "write the code", done: true },
            { item: 2, text: `wire the button ${"and keep going ".repeat(20)}`, done: false },
          ],
          history: [],
          priority: "high",
          projectSlug: "reports",
        },
      ],
      member: null,
    },
    refresh: () => {},
  }),
}));
vi.mock("~/state/use-atom-command", () => ({ useAtomCommand: () => async () => {} }));

describe("TaskBar current gate on a phone", () => {
  it("stays one line inside a 390 px column with a long gate", async () => {
    const screen = await render(
      <div data-testid="column" style={{ width: 390 }}>
        <TaskBar
          environmentId={EnvironmentId.make("primary-env")}
          threadId={ThreadId.make("gated-thread")}
        />
      </div>,
    );
    const column = screen.container.querySelector<HTMLElement>('[data-testid="column"]')!;
    const row = column.querySelector<HTMLElement>("button[aria-expanded]")!;
    expect(row.textContent).toContain("Gate 2 of 2: wire the button");
    expect(column.scrollWidth).toBeLessThanOrEqual(390);
    expect(row.getBoundingClientRect().height).toBeLessThan(48);
  });
});
