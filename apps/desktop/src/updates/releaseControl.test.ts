import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { releaseControlWith } from "../ipc/methods/updates.ts";
import * as DesktopUpdates from "./DesktopUpdates.ts";
import { runReleaseControl, type Gh } from "./releaseControl.ts";

const fakeGh =
  (calls: string[][], paused = "true"): Gh =>
  async (args) => {
    calls.push([...args]);
    if (args[0] === "variable" && args[1] === "get") return paused;
    if (args[0] === "release") return JSON.stringify([{ tagName: "v1" }]);
    if (args[0] === "api") return "7\n";
    return "";
  };

describe("release control", () => {
  it("pause sets the flag and reports paused with the waiting count", async () => {
    const calls: string[][] = [];
    const result = await runReleaseControl("pause", fakeGh(calls));
    assert.deepStrictEqual(calls[0]?.slice(0, 5), [
      "variable",
      "set",
      "RELEASE_PAUSED",
      "--body",
      "true",
    ]);
    assert.strictEqual(result.paused, true);
    assert.strictEqual(result.waiting, 7);
  });

  it("ship_now runs the team release workflow", async () => {
    const calls: string[][] = [];
    await runReleaseControl("ship_now", fakeGh(calls, "false"));
    assert.deepStrictEqual(calls[0]?.slice(0, 3), ["workflow", "run", "team-release.yml"]);
  });

  it("a missing variable reads as not paused", async () => {
    const gh: Gh = async (args) => {
      if (args[0] === "variable") throw new Error("not found");
      return args[0] === "release" ? "[]" : "";
    };
    const result = await runReleaseControl("status", gh);
    assert.deepStrictEqual([result.paused, result.waiting], [false, null]);
  });

  const withState = (runningLocalSha: string | undefined) =>
    Layer.mock(DesktopUpdates.DesktopUpdates, {
      getState: Effect.succeed({ runningLocalSha } as never),
    });

  it.effect("refuses when no staged local build runs", () => {
    const calls: string[][] = [];
    return releaseControlWith(fakeGh(calls))("pause").pipe(
      Effect.flip,
      Effect.map((error) => {
        assert.match(error.message, /staged local build/);
        assert.strictEqual(calls.length, 0);
      }),
      Effect.provide(withState(undefined)),
    );
  });

  it.effect("runs when a staged local build runs", () =>
    releaseControlWith(fakeGh([]))("status").pipe(
      Effect.map((result) => assert.strictEqual(result.waiting, 7)),
      Effect.provide(withState("abc1234")),
    ),
  );
});
