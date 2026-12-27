import type { DesktopUpdateState, ServerRestartPauseStatus } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { LocalBuildCoordinator, useLocalRestartStore } from "./LocalBuildCoordinator";
import { useRestartHoldStore } from "./restartHold";

const test = vi.hoisted(() => ({ install: vi.fn(), pause: vi.fn(), applies: "restart" }));
const command = { threadId: "t1" as never, title: "Fix the tests", label: "Run tests" };

vi.mock(import("../../state/desktopUpdate"), async (original) => ({
  ...(await original()),
  useDesktopUpdateState: () =>
    ({
      status: "idle",
      downloadedVersion: null,
      localUpdateSha: "abc1234",
      localBuild: {
        state: "ready",
        message: "",
        applies: test.applies,
        notes: [{ id: "one:s1", note: "Added one", isNew: true }],
        changes: [{ id: "one", sha: "s1", threadId: "", notes: [], status: "approved" }],
      },
    }) as unknown as DesktopUpdateState,
  useUpdatePreferencesStore: (() => true) as never,
}));
vi.mock(import("../../state/primaryEnvironment"), async (original) => {
  const { Atom } = await import("effect/reactivity");
  return { ...(await original()), primaryEnvironmentIdAtom: Atom.make("local") as never };
});
vi.mock(import("../../state/use-atom-command"), async (original) => ({
  ...(await original()),
  useAtomCommand: (() => test.pause) as never,
}));
vi.mock(import("../../state/use-orchestration-command"), async (original) => ({
  ...(await original()),
  useOrchestrationCommand: (() => vi.fn()) as never,
}));
vi.mock(import("../desktopUpdate.actions"), async (original) => ({
  ...(await original()),
  installDesktopUpdate: test.install,
}));

/** A mounted coordinator on a fake clock. `server.commands` is what the server reports. */
const setup = async (applies = "restart") => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  const server = { commands: [command], actions: [] as string[] };
  test.applies = applies;
  test.install.mockReset();
  test.pause.mockImplementation(async ({ input }: { input: { action: string } }) => {
    server.actions.push(input.action);
    return {
      _tag: "Success",
      value: {
        active: input.action === "start",
        readyCount: 0,
        waiting: [],
        commands: server.commands,
      } satisfies ServerRestartPauseStatus,
    };
  });
  useLocalRestartStore.setState({ phase: "idle", waiting: [], byHand: false });
  useRestartHoldStore.setState({ commands: [], sinceMs: null });
  const screen = await render(<LocalBuildCoordinator />);
  return {
    server,
    minutes: (count: number) => vi.advanceTimersByTimeAsync(count * 60_000),
    [Symbol.asyncDispose]: async () => {
      vi.useRealTimers();
      await screen[Symbol.asyncDispose]();
    },
  };
};

describe("LocalBuildCoordinator", () => {
  it("waits for a background command, then restarts", async () => {
    await using app = await setup();
    await app.minutes(5);
    expect(test.install).not.toHaveBeenCalled();
    expect(useRestartHoldStore.getState().commands).toEqual([command]);
    expect(app.server.actions).not.toContain("start");

    app.server.commands = [];
    await app.minutes(0.5);
    expect(test.install).toHaveBeenCalledTimes(1);
  });

  it("pauses agents after 15 minutes, and still lets the last command finish", async () => {
    await using app = await setup();
    await app.minutes(16);
    expect(app.server.actions).toContain("start");
    expect(test.install).not.toHaveBeenCalled();

    app.server.commands = [];
    await app.minutes(0.1);
    expect(test.install).toHaveBeenCalledTimes(1);
  });

  it("does not wait for commands after Restart now", async () => {
    await using app = await setup();
    await app.minutes(1);
    useLocalRestartStore.getState().set({ phase: "pausing", waiting: [], byHand: true });
    await app.minutes(0.1);
    expect(test.install).toHaveBeenCalledTimes(1);
  });

  it("reloads an interface change at once, because no command stops", async () => {
    await using _app = await setup("reload");
    await vi.advanceTimersByTimeAsync(6_000);
    expect(test.install).toHaveBeenCalledTimes(1);
  });
});
