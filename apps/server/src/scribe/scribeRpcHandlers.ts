import { WS_METHODS } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import * as ScribeEngine from "./ScribeEngine.ts";
import type { FeatureRpcHandlers } from "../wsRpcHandlers.ts";

/** The unfinished-take calls of Scribe. The other Scribe calls are still in `ws.ts`. */
export const makeScribeRpcHandlers = Effect.gen(function* () {
  const scribeEngine = yield* ScribeEngine.ScribeEngine;

  const handlers: FeatureRpcHandlers<
    typeof WS_METHODS.scribeListFailed | typeof WS_METHODS.scribeDeleteFailed
  > = {
    [WS_METHODS.scribeListFailed]: () => scribeEngine.listFailed,
    [WS_METHODS.scribeDeleteFailed]: (input) => scribeEngine.deleteFailed(input),
  };
  return handlers;
});
