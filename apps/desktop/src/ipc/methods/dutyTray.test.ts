import * as Effect from "effect/Effect";
import { it } from "@effect/vitest";
import { describe, expect } from "vite-plus/test";

import { dutyTrayTooltip, toggleDutyPause } from "./dutyTray.ts";

describe("dutyTrayTooltip", () => {
  it("names the running and blocked counts", () => {
    expect(dutyTrayTooltip({ running: 2, blocked: 1, paused: false })).toBe(
      "Leonidas agents: 2 running, 1 blocked",
    );
  });

  it("says when every agent is paused", () => {
    expect(dutyTrayTooltip({ running: 0, blocked: 0, paused: true })).toMatch(
      /^Leonidas agents paused/,
    );
  });

  it("shows no old numbers when no window is open", () => {
    const text = dutyTrayTooltip({ running: 2, blocked: 1, paused: false }, false);
    expect(text).toBe("Leonidas agents: counts update while Leonidas is open");
  });
});

describe("toggleDutyPause", () => {
  const run = (hasMain: boolean) =>
    Effect.gen(function* () {
      const sent: Array<{ action: string; reveal: boolean }> = [];
      yield* toggleDutyPause({
        hasMainWindow: Effect.succeed(hasMain),
        dispatch: (action, { reveal }) => Effect.sync(() => void sent.push({ action, reveal })),
      });
      return sent;
    });

  it.effect("opens the window so the pause goes through when none exists", () =>
    Effect.gen(function* () {
      expect(yield* run(false)).toEqual([{ action: "duties-toggle-pause", reveal: true }]);
    }),
  );

  it.effect("stays quiet when the window exists", () =>
    Effect.gen(function* () {
      expect(yield* run(true)).toEqual([{ action: "duties-toggle-pause", reveal: false }]);
    }),
  );
});
