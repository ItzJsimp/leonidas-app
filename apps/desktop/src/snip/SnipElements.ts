// @effect-diagnostics nodeBuiltinImport:off -- This desktop-only helper owns a Node child process.
// Main-process side of the control lookup. The overlay works without it: a lookup only adds finer rectangles.
import * as NodeChildProcess from "node:child_process";

import type { SnipPoint, SnipRect, SnipWindow } from "./SnipGeometry.ts";

export type SnipElementRequest = {
  readonly window: Pick<SnipWindow, "id" | "title" | "bounds" | "processId">;
  readonly point: SnipPoint;
  /** Scale of the display that holds the point. */
  readonly scale: number;
};
export type SnipElementResult = {
  readonly windowId: number;
  readonly rects: ReadonlyArray<SnipRect>;
};

export type SnipElementFinder = {
  /** Asks for the controls under a point. The newest question replaces an unanswered one. */
  readonly hover: (window: SnipWindow, point: SnipPoint, scale: number) => void;
  readonly close: () => void;
};

export function startSnipElementFinder(
  workerPath: string,
  onResult: (result: SnipElementResult) => void,
): SnipElementFinder {
  let child: NodeChildProcess.ChildProcess | undefined;
  let ready = false;
  let waiting: SnipElementRequest | undefined;
  try {
    child = NodeChildProcess.fork(workerPath, [], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      execArgv: [],
      stdio: ["ignore", "ignore", "inherit", "ipc"],
    });
  } catch {
    return { hover: () => undefined, close: () => undefined };
  }
  const stop = () => {
    child = undefined;
  };
  child.once("error", stop);
  child.once("exit", stop);
  const send = (request: SnipElementRequest) => child?.send(request, () => undefined);
  child.on("message", (message) => {
    if (message === "ready") {
      ready = true;
      if (waiting) send(waiting);
      waiting = undefined;
    } else if (child) onResult(message as SnipElementResult);
  });
  return {
    hover: ({ id, title, bounds, processId }, point, scale) => {
      const request = {
        window: { id, title, bounds, ...(processId === undefined ? {} : { processId }) },
        point,
        scale,
      };
      if (ready) send(request);
      else waiting = request;
    },
    close: () => {
      const running = child;
      child = undefined;
      running?.kill();
    },
  };
}
