import { afterEach, describe, expect, it } from "vite-plus/test";

import { noteRestartCommands, restartHoldStep, useRestartHoldStore } from "./restartHold";

const MINUTE = 60_000;
const command = { threadId: "t1" as never, title: "Fix the tests", label: "Run tests" };

describe("restartHoldStep", () => {
  const held = { commandCount: 1, waitedMs: 0, approved: false };

  it("goes when no command runs", () => {
    expect(restartHoldStep({ ...held, commandCount: 0 })).toBe("go");
  });

  it("waits for a command, and pauses agents only for an approved change after 15 minutes", () => {
    expect(restartHoldStep(held)).toBe("wait");
    expect(restartHoldStep({ ...held, approved: true, waitedMs: 14 * MINUTE })).toBe("wait");
    expect(restartHoldStep({ ...held, approved: true, waitedMs: 15 * MINUTE })).toBe("pause");
    expect(restartHoldStep({ ...held, waitedMs: 60 * MINUTE })).toBe("wait");
  });

  it("never waits more than 4 hours", () => {
    expect(restartHoldStep({ ...held, waitedMs: 240 * MINUTE })).toBe("go");
  });
});

describe("noteRestartCommands", () => {
  afterEach(() => useRestartHoldStore.setState({ commands: [], sinceMs: null }));

  it("measures from the first command, also across a gap and a newer build", () => {
    expect(noteRestartCommands([], 1_000)).toEqual({ commandCount: 0, waitedMs: 0 });
    expect(noteRestartCommands([command], 2_000)).toEqual({ commandCount: 1, waitedMs: 0 });
    expect(noteRestartCommands([], 5_000)).toEqual({ commandCount: 0, waitedMs: 3_000 });
    expect(noteRestartCommands([command, command], 9_000)).toEqual({
      commandCount: 2,
      waitedMs: 7_000,
    });
    expect(useRestartHoldStore.getState().commands).toHaveLength(2);
  });
});
