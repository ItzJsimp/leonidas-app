import "~/index.css";
import type { TaskBoardDailyReview, TaskBoardTask } from "@t3tools/contracts";
import { Atom, AsyncResult } from "effect/reactivity";
import { Profiler } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { AppAtomRegistryProvider, appAtomRegistry } from "~/rpc/atomRegistry";

import { act, render } from "../../../test/render";

const mocks = vi.hoisted(() => ({ read: null as unknown, reopen: vi.fn() }));

vi.mock("~/state/taskBoard", () => ({
  taskBoardDailyReviewQuery: () => mocks.read,
  taskBoardProofReopen: {},
}));
vi.mock("~/state/use-atom-command", () => ({ useAtomCommand: () => mocks.reopen }));

import { ReviewView, type ReviewViewProps } from "./ReviewView";
import type { TaskActions } from "./taskBoard.types";

const task = (id: string, title: string, patch: Partial<TaskBoardTask> = {}) =>
  ({
    id,
    title,
    project: "Leonidas",
    projectSlug: "leonidas",
    description: "",
    status: "review",
    updatedAt: 1,
    claimedBy: null,
    ...patch,
  }) as TaskBoardTask;

const read = (): TaskBoardDailyReview => ({
  needsEyes: [task("eyes", "Check the export button")],
  closedByProof: [task("closed", "Fix the menu focus", { status: "done" })],
});

const readAtom = Atom.make<AsyncResult.AsyncResult<TaskBoardDailyReview, never>>(
  AsyncResult.success(read()),
).pipe(Atom.keepAlive);

const setStatus = vi.fn();
const sendBack = vi.fn();
const actions = {
  canEdit: true,
  setStatus,
  sendBack,
  answerRequest: vi.fn(),
  isBusy: () => false,
} as unknown as TaskActions;

const props: ReviewViewProps = {
  environmentId: "env" as ReviewViewProps["environmentId"],
  workspaceId: undefined,
  ready: true,
  member: "Jake",
  revision: "1",
  actions,
  projectNames: "{}",
  selectedId: null,
  onOpen: () => {},
  onChanged: () => {},
  onShowAll: () => {},
};

const tree = (next: ReviewViewProps, onRender: () => void = () => {}) => (
  <AppAtomRegistryProvider>
    <Profiler id="review" onRender={onRender}>
      <ReviewView {...next} />
    </Profiler>
  </AppAtomRegistryProvider>
);

function setup() {
  appAtomRegistry.set(readAtom, AsyncResult.success(read()));
  mocks.read = readAtom;
  mocks.reopen.mockResolvedValue({ _tag: "Success" });
  setStatus.mockClear();
  sendBack.mockClear();
  mocks.reopen.mockClear();
  window.localStorage.clear();
}

describe("Daily review view", () => {
  it("approves, sends back and reopens with one click each", async () => {
    setup();
    await using _screen = await render(tree(props));

    await page.getByRole("button", { name: "Approve: Check the export button" }).click();
    expect(setStatus).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "eyes", section: "leonidas" }),
      "done",
    );

    await page.getByRole("button", { name: "Send back: Check the export button" }).click();
    expect(sendBack).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "eyes" }),
      "Sent back from the Daily review.",
    );

    await page.getByRole("button", { name: "Reopen: Fix the menu focus" }).click();
    expect(mocks.reopen).toHaveBeenCalledWith({
      environmentId: "env",
      input: { taskId: "closed", actor: "Jake" },
    });
  });

  it("renders again only when the read changes", async () => {
    setup();
    const commits = vi.fn();
    await using screen = await render(tree(props, commits));
    const rows = () => screen.container.querySelectorAll("li").length;
    await expect.poll(rows).toBe(2);
    commits.mockClear();

    // A refetch with the same cards publishes a new result and draws nothing.
    await act(() => appAtomRegistry.set(readAtom, AsyncResult.success(read())));
    expect(commits).not.toHaveBeenCalled();

    const changed = { ...read(), needsEyes: [] };
    await act(() => appAtomRegistry.set(readAtom, AsyncResult.success(changed)));
    await expect.poll(rows).toBe(1);
    expect(commits).toHaveBeenCalled();
  });
});
