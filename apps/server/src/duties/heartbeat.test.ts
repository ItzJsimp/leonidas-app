import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { ProcessRunInput, ProcessRunner } from "../processRunner.ts";
import {
  HEARTBEAT_TASK,
  heartbeatTaskScript,
  heartbeatWatchScript,
  syncHeartbeatTask,
} from "./heartbeat.ts";

const decode = (base64: string) => Buffer.from(base64, "base64").toString("utf16le");

const sent = (wanted: boolean) =>
  Effect.gen(function* () {
    const calls: ProcessRunInput[] = [];
    const runner: ProcessRunner["Service"] = {
      run: (input) =>
        Effect.sync(() => {
          calls.push(input);
          return {
            stdout: "",
            stderr: "",
            code: 0 as never,
            timedOut: false,
            stdoutTruncated: false,
            stderrTruncated: false,
            stdoutInvalidUtf8: false,
            stderrInvalidUtf8: false,
          };
        }),
    };
    yield* syncHeartbeatTask(runner, "C:/it's/hb.txt", wanted);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.command, "powershell.exe");
    return decode(calls[0]!.args.at(-1)!);
  });

describe("duty heartbeat alarm", () => {
  it.effect("registers a task that carries the whole watch script", () =>
    Effect.gen(function* () {
      const script = yield* sent(true);
      assert.include(script, `Register-ScheduledTask -TaskName '${HEARTBEAT_TASK}'`);
      const inner = /-EncodedCommand ([A-Za-z0-9+/=]+)'/.exec(script)![1]!;
      assert.equal(decode(inner), heartbeatWatchScript("C:/it's/hb.txt"));
      assert.include(decode(inner), "$f = 'C:/it''s/hb.txt'");
    }),
  );

  it.effect("removes the task when no Duty is on", () =>
    Effect.gen(function* () {
      const script = yield* sent(false);
      assert.equal(script, heartbeatTaskScript("", false));
      assert.include(script, "Unregister-ScheduledTask");
    }),
  );
});
