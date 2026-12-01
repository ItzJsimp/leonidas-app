import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { TaskBar, TaskNotice } from "./TaskBar";

// The one card on the board. The test moves it the way a board refresh does.
const board = vi.hoisted(() => ({ status: "in_progress" }));

vi.mock("./taskBarStore", () => {
  const state = { expanded: false, setExpanded: () => {}, syncReview: () => {} };
  return { useTaskBarStore: (select: (value: typeof state) => unknown) => select(state) };
});
vi.mock("~/state/entities", () => ({
  useThreadShells: () => [],
  useQuietThreadShell: () => null,
}));
vi.mock("~/state/environments", () => ({ usePrimaryEnvironmentId: () => "primary-env" }));
vi.mock("~/components/workspace/useActiveAiosWorkspace", () => ({
  useActiveAiosWorkspace: () => ({ scope: {}, scopeReady: true }),
}));
vi.mock("~/state/taskBoard", () => ({
  taskBoardWorkspaceQuery: () => "board",
  taskBoardCardUpdate: {},
}));
vi.mock("~/state/query", () => ({
  useEnvironmentQuery: () => ({
    data: {
      tasks: [
        {
          id: "moving",
          title: "Moving card",
          status: board.status,
          updatedAt: "2026-11-08T10:00:00Z",
          threadIds: ["moving-thread"],
          claimedAgent: null,
          checklist: null,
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

const target = {
  environmentId: EnvironmentId.make("primary-env"),
  threadId: ThreadId.make("moving-thread"),
};
// The chat mounts both: the notice stays put while the bar hides and shows.
const bar = () => (
  <>
    <TaskNotice {...target} />
    <TaskBar {...target} />
  </>
);

const mount = async () => {
  board.status = "in_progress";
  const screen = await render(bar());
  return {
    screen,
    moveTo: (status: string) => {
      board.status = status;
      return screen.rerender(bar());
    },
    liveRegion: () => screen.container.querySelector('[role="status"][aria-live="polite"]')!,
  };
};

describe("TaskBar screen reader notice", () => {
  it("speaks again when a card sent back returns to review", async () => {
    const view = await mount();
    await using _screen = view.screen;
    await view.moveTo("review");
    expect(view.liveRegion().textContent).toBe("Task ready for review: Moving card");

    await view.moveTo("in_progress");
    expect(view.liveRegion().textContent).toBe("");
    await view.moveTo("review");
    expect(view.liveRegion().textContent).toBe("Task ready for review: Moving card");
  });

  it("says done in the same live region that was there before the move", async () => {
    const view = await mount();
    await using _screen = view.screen;
    await view.moveTo("review");
    const region = view.liveRegion();

    await view.moveTo("done");
    expect(view.liveRegion()).toBe(region);
    expect(region.textContent).toBe("Task done: Moving card");
  });
});
