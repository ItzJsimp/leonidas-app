import { describe, expect, it } from "@effect/vitest";
import {
  EnvironmentId,
  type TaskBoardWorkspaceReply,
  type TaskBoardWorkspaceSnapshot,
  WS_METHODS,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { AsyncResult, Atom, AtomRegistry } from "effect/reactivity";

import { AVAILABLE_CONNECTION_STATE } from "../connection/model.ts";
import * as EnvironmentRegistry from "../connection/registry.ts";
import * as EnvironmentSupervisor from "../connection/supervisor.ts";
import type * as RpcSession from "../rpc/session.ts";
import { createTaskBoardWorkspaceQueryAtomFamily } from "./taskBoardWorkspace.ts";

const BOARD: TaskBoardWorkspaceSnapshot = {
  member: "member",
  aiosRoot: null,
  aiosConnected: false,
  checkedAt: 1,
  projects: [],
  tasks: [],
  version: "v1",
};

describe("task board workspace query", () => {
  it.effect("names the board it holds and keeps it when the server says unchanged", () =>
    Effect.gen(function* () {
      const sent: Array<string | undefined> = [];
      let answer: TaskBoardWorkspaceReply = BOARD;
      const sessionFor = () =>
        ({
          client: {
            [WS_METHODS.taskBoardWorkspace]: (input: { readonly knownVersion?: string }) =>
              Effect.sync(() => {
                sent.push(input.knownVersion);
                return answer;
              }),
          },
        }) as unknown as RpcSession.RpcSession;
      const state = yield* SubscriptionRef.make({
        ...AVAILABLE_CONNECTION_STATE,
        desired: true,
        phase: "connected" as const,
      });
      const session = yield* SubscriptionRef.make(Option.some(sessionFor()));
      const supervisor = {
        target: { environmentId: "one" },
        state,
        session,
      } as unknown as EnvironmentSupervisor.EnvironmentSupervisor["Service"];
      const registryService = {
        run: (_id: EnvironmentId, effect: Effect.Effect<unknown>) =>
          Effect.provideService(effect, EnvironmentSupervisor.EnvironmentSupervisor, supervisor),
        followStream: (_id: EnvironmentId, stream: Stream.Stream<unknown>) =>
          Stream.provideService(stream, EnvironmentSupervisor.EnvironmentSupervisor, supervisor),
      } as unknown as EnvironmentRegistry.EnvironmentRegistry["Service"];
      const family = createTaskBoardWorkspaceQueryAtomFamily(
        Atom.runtime(Layer.succeed(EnvironmentRegistry.EnvironmentRegistry, registryService)),
        { label: "test.task-board" },
      );
      const atom = family({ environmentId: EnvironmentId.make("one"), input: {} });
      const registry = AtomRegistry.make();
      const unmount = registry.mount(atom);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          unmount();
          registry.dispose();
        }),
      );
      const read = AtomRegistry.getResult(registry, atom, { suspendOnWaiting: true }).pipe(
        Effect.tap(() => Effect.yieldNow),
      );

      const first = yield* read;
      answer = { unchanged: true, version: "v1" };
      registry.refresh(atom);
      expect(yield* read).toBe(first);

      // A dropped connection: the new session is still asked with the held version.
      yield* SubscriptionRef.set(session, Option.some(sessionFor()));
      expect(yield* read).toBe(first);

      // An older server sends the whole board without a version.
      const { version: _version, ...old } = { ...BOARD, member: "other" };
      answer = old;
      registry.refresh(atom);
      expect((yield* read).member).toBe("other");
      registry.refresh(atom);
      yield* read;

      expect(sent[0]).toBe("");
      expect(sent.slice(1, -1).every((version) => version === "v1")).toBe(true);
      expect(sent.at(-1)).toBe("");
      expect(AsyncResult.isSuccess(registry.get(atom))).toBe(true);
    }),
  );
});
