// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as NetService from "@t3tools/shared/Net";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import * as ImageService from "./ImageService.ts";

const makeLayer = (stateDir: string) =>
  ImageService.layer.pipe(
    Layer.provide(ServerSecretStore.layer),
    Layer.provide(NetService.layer),
    Layer.provide(ServerConfig.layerTest(process.cwd(), stateDir)),
    Layer.provide(NodeServices.layer),
  );

describe("ImageService agent approval persistence", () => {
  it.effect("defaults to required and unseen, then persists seen and required across reloads", () =>
    Effect.gen(function* () {
      const stateDir = yield* Effect.acquireRelease(
        Effect.promise(() => NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "image-approval-"))),
        (dir) => Effect.promise(() => NodeFSP.rm(dir, { recursive: true, force: true })),
      );

      yield* Effect.gen(function* () {
        const images = yield* ImageService.ImageService;
        expect(yield* images.agentApproval()).toEqual({ required: true, seen: false });
        expect(yield* images.agentApproval(true)).toEqual({ required: true, seen: true });
        expect(yield* images.setAgentApproval({ required: false })).toEqual({
          required: false,
          seen: true,
        });
      }).pipe(Effect.provide(makeLayer(stateDir)));

      yield* Effect.gen(function* () {
        const images = yield* ImageService.ImageService;
        expect(yield* images.agentApproval()).toEqual({ required: false, seen: true });
        expect(yield* images.setAgentApproval({ required: true })).toEqual({
          required: true,
          seen: true,
        });
      }).pipe(Effect.provide(makeLayer(stateDir)));
    }),
  );
});
