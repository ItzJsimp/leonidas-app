import { describe, expect, it } from "vite-plus/test";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

import { ORCHESTRATION_V2_WS_METHODS } from "./orchestrationV2.ts";
import { WS_METHODS, WsRpcGroup, WsSubscribeServerConfigRpc } from "./rpc.ts";
import { hashServerProviderMetadata, type ServerProviders } from "./server.ts";

describe("subscribeServerConfig payload compatibility", () => {
  it("is carried by a server that declares it", () => {
    const decoded = Schema.decodeSync(WsSubscribeServerConfigRpc.payloadSchema)({
      environmentThemes: true,
    });
    expect(decoded).toEqual({ environmentThemes: true });
  });

  it("stays optional, so a client that never sends it still subscribes", () => {
    const decoded = Schema.decodeSync(WsSubscribeServerConfigRpc.payloadSchema)({});
    expect(decoded).toEqual({});
  });

  it("accepts optional knownProviderMetadataHash and hashes heavy provider metadata deterministically", () => {
    const decoded = Schema.decodeSync(WsSubscribeServerConfigRpc.payloadSchema)({
      knownProviderMetadataHash: "0123456789abcdef",
    });
    expect(decoded).toEqual({ knownProviderMetadataHash: "0123456789abcdef" });

    const empty = [
      { instanceId: "claude", driver: "claudeAgent", skills: [] },
    ] as unknown as ServerProviders;
    expect(hashServerProviderMetadata(empty)).toBeUndefined();

    const withSkillsA = [
      {
        instanceId: "claude",
        driver: "claudeAgent",
        skills: [{ name: "review", path: "/a", enabled: true }],
      },
    ] as unknown as ServerProviders;
    const withSkillsB = [
      {
        instanceId: "claude",
        driver: "claudeAgent",
        skills: [{ name: "ship", path: "/b", enabled: true }],
      },
    ] as unknown as ServerProviders;
    const hashA = hashServerProviderMetadata(withSkillsA);
    expect(hashA).toMatch(/^[0-9a-f]{16}$/);
    expect(hashServerProviderMetadata(withSkillsA)).toBe(hashA);
    expect(hashServerProviderMetadata(withSkillsB)).not.toBe(hashA);
    const withSkillsReordered = [
      {
        instanceId: "claude",
        driver: "claudeAgent",
        skills: [{ enabled: true, path: "/a", name: "review", extra: undefined }],
      },
    ] as unknown as ServerProviders;
    expect(hashServerProviderMetadata(withSkillsReordered)).toBe(hashA);
  });
});

describe("WebSocket RPC contracts", () => {
  it("exposes only the V2 orchestration transport surface", () => {
    const methods = [...WsRpcGroup.requests.keys()];

    expect(methods).toEqual(expect.arrayContaining(Object.values(ORCHESTRATION_V2_WS_METHODS)));
    expect(methods.filter((method) => method.startsWith("orchestrationV1."))).toEqual([]);
  });

  it("rejects server-internal commands sent to dispatchCommand", () => {
    const dispatchCommand = WsRpcGroup.requests.get(ORCHESTRATION_V2_WS_METHODS.dispatchCommand);
    if (dispatchCommand === undefined) throw new Error("dispatchCommand is not registered");
    const decode = Schema.decodeUnknownExit(dispatchCommand.payloadSchema);

    expect(
      Exit.isFailure(
        decode({
          type: "checkpoint.rollback.fail",
          commandId: "forged-rollback-failure",
          threadId: "thread-1",
          requestId: "rollback-1",
          message: "Forged failure.",
        }),
      ),
    ).toBe(true);
    expect(
      Exit.isSuccess(
        decode({
          type: "checkpoint.rollback",
          commandId: "rollback-1",
          threadId: "thread-1",
          scopeId: "scope-1",
          checkpointId: "checkpoint-1",
        }),
      ),
    ).toBe(true);
  });

  it("lets the server pick a new worktree's folder", () => {
    const createWorktree = WsRpcGroup.requests.get(WS_METHODS.vcsCreateWorktree);
    if (createWorktree === undefined) throw new Error("vcs.createWorktree is not registered");
    const decode = Schema.decodeUnknownExit(createWorktree.payloadSchema);
    const request = { cwd: "/repo", refName: "main", newRefName: "feature/x" };

    expect(Exit.isSuccess(decode({ ...request, path: null }))).toBe(true);
    expect(Exit.isFailure(decode({ ...request, path: "/repo/.git/hooks" }))).toBe(true);
  });
});
