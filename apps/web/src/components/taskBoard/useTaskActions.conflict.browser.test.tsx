import { useEffect } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { act, render } from "../../../test/render";

const mocks = vi.hoisted(() => ({ run: vi.fn(), toast: vi.fn() }));

vi.mock(import("@tanstack/react-router"), async (original) => ({
  ...(await original()),
  useNavigate: () => vi.fn(),
}));
vi.mock("@effect/atom-react", () => ({ useAtomValue: () => true }));
vi.mock("@t3tools/client-runtime/state/runtime", () => ({
  isAtomCommandInterrupted: () => false,
  squashAtomCommandFailure: (result: { failure: unknown }) => result.failure,
}));
vi.mock("~/state/use-atom-command", () => ({ useAtomCommand: () => mocks.run }));
vi.mock("~/state/taskBoard", () => ({
  taskBoardCardUpdate: { permissionAtom: () => ({}) },
  taskBoardRequestAnswer: {},
  taskBoardShare: {},
}));
vi.mock("~/state/entities", () => ({
  useProjects: () => [],
  readProjects: () => [],
  readThreadShell: () => null,
}));
vi.mock("~/hooks/useHandleNewThread", () => ({ useNewThreadHandler: () => vi.fn() }));
vi.mock("~/composerDraftStore", () => ({ useComposerDraftStore: {} }));
vi.mock("~/components/workspace/aiosWorkspaceStore", () => ({ activeWorkspaceId: () => null }));
vi.mock("~/components/ui/toast", () => ({ toastManager: { add: mocks.toast } }));

import { useTaskActions, type UseTaskActionsResult } from "./useTaskActions";
import type { TaskView } from "./taskBoard.logic";

const task = {
  id: "t1",
  section: "demo",
  title: "Ship it",
  priority: "medium",
  updatedAt: "v1",
} as unknown as TaskView;
const saved = (updatedAt: number) => ({ _tag: "Success", value: { updatedAt } });
const stale = { _tag: "Failure", failure: { reason: "stale_revision" } };

type Out = { current: UseTaskActionsResult | null };

function Harness({ onResult }: { onResult: (result: UseTaskActionsResult) => void }) {
  const result = useTaskActions({
    environmentId: "env" as never,
    member: "me",
    aiosRoot: null,
    projects: [],
    selectedSlug: null,
    refresh: () => {},
  });
  useEffect(() => {
    onResult(result);
  });
  return null;
}

const mount = (out: Out) => {
  mocks.run.mockReset();
  mocks.toast.mockReset();
  return render(<Harness onResult={(result) => (out.current = result)} />, { router: false });
};

describe("a stale_revision refusal", () => {
  it("keeps the edit as a conflict, shows no toast, then re-sends it without the version", async () => {
    const latest: Out = { current: null };
    await using _screen = await mount(latest);
    mocks.run.mockResolvedValueOnce(stale);
    await act(async () => latest.current!.actions.setTitle(task, "Ship it now"));

    expect(mocks.run.mock.calls[0]![0].input).toMatchObject({
      title: "Ship it now",
      expectedUpdatedAt: "v1",
    });
    expect(mocks.toast).not.toHaveBeenCalled();
    expect(latest.current!.actions.conflict?.patch).toEqual({ title: "Ship it now" });

    mocks.run.mockResolvedValueOnce(saved(2));
    await act(async () => latest.current!.actions.resolveConflict(true));

    expect(latest.current!.actions.conflict).toBeNull();
    const resent = mocks.run.mock.calls[1]![0].input;
    expect(resent.title).toBe("Ship it now");
    expect(resent).not.toHaveProperty("expectedUpdatedAt");
  });

  it("drops the edit when the user keeps the current card", async () => {
    const latest: Out = { current: null };
    await using _screen = await mount(latest);
    mocks.run.mockResolvedValueOnce(stale);
    await act(async () => latest.current!.actions.setTitle(task, "Mine"));
    await act(async () => latest.current!.actions.resolveConflict(false));

    expect(latest.current!.actions.conflict).toBeNull();
    expect(mocks.run).toHaveBeenCalledTimes(1);
  });

  it("does not re-send a Done when edit, which counts items by number", async () => {
    const latest: Out = { current: null };
    await using _screen = await mount(latest);
    mocks.run.mockResolvedValueOnce(stale);
    await act(async () => latest.current!.actions.tickGate(task, 0, true));
    expect(latest.current!.actions.conflict).not.toBeNull();

    await act(async () => latest.current!.actions.resolveConflict(true));
    expect(mocks.run).toHaveBeenCalledTimes(1);
  });

  it("still toasts other failures", async () => {
    const latest: Out = { current: null };
    await using _screen = await mount(latest);
    mocks.run.mockResolvedValueOnce({ _tag: "Failure", failure: { reason: "boom" } });
    await act(async () => latest.current!.actions.setTitle(task, "x"));
    expect(latest.current!.actions.conflict).toBeNull();
    expect(mocks.toast).toHaveBeenCalled();
  });

  it("undoes edits with Ctrl+Z in order, each with the version the edit saved", async () => {
    const latest: Out = { current: null };
    await using _screen = await mount(latest);
    mocks.run.mockResolvedValue(saved(5));
    await act(async () => latest.current!.actions.setTitle(task, "One"));
    await act(async () => latest.current!.actions.setPriority(task, "high"));
    expect(latest.current!.undo.toast?.label).toBe("Priority set to High");

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true }));
    });
    expect(mocks.run.mock.calls[2]![0].input).toMatchObject({
      priority: "medium",
      expectedUpdatedAt: 5,
    });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true }));
    });
    expect(mocks.run.mock.calls[3]![0].input).toMatchObject({
      title: "Ship it",
      expectedUpdatedAt: 5,
    });
    expect(mocks.run.mock.calls[3]![0].input).not.toHaveProperty("priority");
  });

  it("shows the conflict and never overwrites when an undo is stale", async () => {
    const latest: Out = { current: null };
    await using _screen = await mount(latest);
    mocks.run.mockResolvedValueOnce(saved(5));
    await act(async () => latest.current!.actions.setTitle(task, "Mine"));
    mocks.run.mockResolvedValueOnce(stale);
    await act(async () => latest.current!.undo.undo());

    expect(latest.current!.actions.conflict?.patch).toEqual({ title: "Ship it" });
    expect(mocks.run).toHaveBeenCalledTimes(2);
    // The failed step is gone, so a second Ctrl+Z has nothing to send.
    await act(async () => latest.current!.undo.undo());
    expect(mocks.run).toHaveBeenCalledTimes(2);
  });

  it("ignores Ctrl+Z while focus is in a text field", async () => {
    const latest: Out = { current: null };
    await using _screen = await mount(latest);
    mocks.run.mockResolvedValue(saved(5));
    await act(async () => latest.current!.actions.setTitle(task, "One"));
    const field = document.body.appendChild(document.createElement("input"));
    await act(async () => {
      field.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true }));
    });
    field.remove();
    expect(mocks.run).toHaveBeenCalledTimes(1);
  });
});
