// @effect-diagnostics nodeBuiltinImport:off -- The test needs real file IO behind a blocked event loop.
import * as NodeFSP from "node:fs/promises";

import { assert, describe, it } from "@effect/vitest";

import { withSnipDeadline } from "./SnipDeadline.ts";

describe("withSnipDeadline", () => {
  it("does not count time while the main process is stalled", async () => {
    const work = withSnipDeadline(
      NodeFSP.stat(".").then(() => "captured"),
      40,
      10,
    );
    const until = performance.now() + 150;
    while (performance.now() < until);
    assert.strictEqual(await work, "captured");
  });

  it("still fails work that never finishes", async () => {
    const failure = await withSnipDeadline(new Promise(() => undefined), 30, 10).catch(
      (error: Error) => error.message,
    );
    assert.strictEqual(failure, "The screen capture did not finish.");
  });
});
