import "~/index.css";

import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { ComposerBanner } from "./ComposerBanner";
import { ComposerSurface } from "./ComposerSurface";
import { TaskBar, TaskNotice } from "./TaskBar";

// The one card on the board. The test moves it the way a board refresh does.
const board = vi.hoisted(() => ({ status: "in_progress" }));

vi.mock("./taskBarStore", () => {
  const state = { expanded: false, setExpanded: () => {} };
  return { useTaskBarStore: (select: (value: typeof state) => unknown) => select(state) };
});
vi.mock("~/state/entities", () => ({
  useThreadShells: () => [],
  useThreadProjection: () => null,
  useQuietThreadShell: () => null,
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

// The tabs above the message box share one column. Every surface that shows an edge keeps a curve.
const stackWith = async (...above: React.ReactNode[]) => {
  board.status = "in_progress";
  const screen = await render(
    <ComposerSurface.Shell>
      <ComposerBanner.Column>
        {above}
        <TaskBar {...target} />
      </ComposerBanner.Column>
    </ComposerSurface.Shell>,
  );
  const attachments = [
    ...screen.container.querySelectorAll<HTMLElement>('[data-slot="composer-banner-attachment"]'),
  ];
  const corner = (attachment: HTMLElement, side: "TopLeft" | "TopRight") =>
    getComputedStyle(
      attachment.querySelector('[data-composer-banner-surface="attached"]')!,
      "::before",
    )[`border${side}Radius`];
  return { screen, attachments, corner };
};

const question = (
  <ComposerBanner.Attachment key="question">
    <ComposerBanner.Root data-chat-composer-top-drawer="true">Question</ComposerBanner.Root>
  </ComposerBanner.Attachment>
);

describe("TaskBar in the tab stack", () => {
  it("is as wide as the question card above it", async () => {
    const { screen, attachments } = await stackWith(question);
    await using _screen = screen;
    const [above, task] = attachments.map((element) => element.getBoundingClientRect());
    expect(task!.width).toBe(above!.width);
    expect(task!.left).toBe(above!.left);
  });

  it("rounds only the top of the stack, so the bar joins the card above it", async () => {
    const { screen, attachments, corner } = await stackWith(question);
    await using _screen = screen;
    expect([corner(attachments[0]!, "TopLeft"), corner(attachments[0]!, "TopRight")]).toEqual([
      "16px",
      "16px",
    ]);
    expect([corner(attachments[1]!, "TopLeft"), corner(attachments[1]!, "TopRight")]).toEqual([
      "0px",
      "0px",
    ]);
  });

  it("rounds its own top corners when nothing sits above it", async () => {
    const { screen, attachments, corner } = await stackWith();
    await using _screen = screen;
    expect([corner(attachments[0]!, "TopLeft"), corner(attachments[0]!, "TopRight")]).toEqual([
      "16px",
      "16px",
    ]);
  });

  it("rounds the corner a right-hand shoulder tab leaves open", async () => {
    const { screen, attachments, corner } = await stackWith(
      <ComposerBanner.Attachment key="shoulder" data-shoulder="end">
        <ComposerBanner.Root width="content" className="ml-auto">
          Saved drafts
        </ComposerBanner.Root>
      </ComposerBanner.Attachment>,
    );
    await using _screen = screen;
    expect([corner(attachments[1]!, "TopLeft"), corner(attachments[1]!, "TopRight")]).toEqual([
      "16px",
      "0px",
    ]);
  });
});
