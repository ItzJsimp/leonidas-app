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
  updatedAt: "v1",
} as unknown as TaskView;
const stale = { _tag: "Failure", failure: { reason: "stale_revision" } };
const offline = { _tag: "Failure", failure: { message: "Socket is not connected" } };
const ok = { _tag: "Success" };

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

describe("an edit made while the connection is down", () => {
  it("waits in the queue with no toast, then is sent again by Try again", async () => {
    const latest: Out = { current: null };
    await using _screen = await mount(latest);
    mocks.run.mockResolvedValueOnce(offline);
    await act(async () => latest.current!.actions.setTitle(task, "Ship it now"));

    expect(latest.current!.actions.offline.count).toBe(1);
    expect(mocks.toast).not.toHaveBeenCalled();
    expect(latest.current!.actions.conflict).toBeNull();

    mocks.run.mockResolvedValueOnce(ok);
    await act(async () => latest.current!.actions.offline.retry());

    expect(latest.current!.actions.offline.count).toBe(0);
    expect(mocks.run.mock.calls[1]![0].input).toMatchObject({
      title: "Ship it now",
      expectedUpdatedAt: "v1",
    });
  });

  it("stays queued while the connection is still down", async () => {
    const latest: Out = { current: null };
    await using _screen = await mount(latest);
    mocks.run.mockResolvedValueOnce(offline).mockResolvedValueOnce(offline);
    await act(async () => latest.current!.actions.setTitle(task, "A"));
    await act(async () => latest.current!.actions.offline.retry());

    expect(latest.current!.actions.offline.count).toBe(1);
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it("sends queued edits in order and checks the version only on the first per card", async () => {
    const latest: Out = { current: null };
    await using _screen = await mount(latest);
    mocks.run.mockResolvedValueOnce(offline).mockResolvedValueOnce(offline);
    await act(async () => latest.current!.actions.setTitle(task, "First"));
    await act(async () => latest.current!.actions.setDue(task, "2026-12-31"));
    expect(latest.current!.actions.offline.count).toBe(2);

    mocks.run.mockResolvedValue(ok);
    await act(async () => latest.current!.actions.offline.retry());

    const [first, second] = [mocks.run.mock.calls[2]![0].input, mocks.run.mock.calls[3]![0].input];
    expect(first).toMatchObject({ title: "First", expectedUpdatedAt: "v1" });
    expect(second).toMatchObject({ due: "2026-12-31" });
    expect(second).not.toHaveProperty("expectedUpdatedAt");
    expect(latest.current!.actions.offline.count).toBe(0);
  });

  it("turns a queued edit into a conflict when the card changed meanwhile", async () => {
    const latest: Out = { current: null };
    await using _screen = await mount(latest);
    mocks.run.mockResolvedValueOnce(offline);
    await act(async () => latest.current!.actions.setTitle(task, "Mine"));
    mocks.run.mockResolvedValueOnce(stale);
    await act(async () => latest.current!.actions.offline.retry());

    expect(latest.current!.actions.offline.count).toBe(0);
    expect(latest.current!.actions.conflict?.patch).toEqual({ title: "Mine" });
  });

  it("drops the queue when the user discards the changes", async () => {
    const latest: Out = { current: null };
    await using _screen = await mount(latest);
    mocks.run.mockResolvedValueOnce(offline);
    await act(async () => latest.current!.actions.setTitle(task, "x"));
    await act(async () => latest.current!.actions.offline.discard());

    expect(latest.current!.actions.offline.count).toBe(0);
    expect(mocks.run).toHaveBeenCalledTimes(1);
  });
});
