import type { TaskBoardWorkspaceSnapshot } from "@t3tools/contracts";
import { describe, expect, it } from "@effect/vitest";

import { makeWorkspaceVersioner } from "./workspaceVersion.ts";

const board = (checkedAt: number, title = "Card"): TaskBoardWorkspaceSnapshot =>
  ({
    member: "member",
    aiosRoot: null,
    aiosConnected: false,
    checkedAt,
    projects: [],
    tasks: [{ id: "one", title }],
  }) as unknown as TaskBoardWorkspaceSnapshot;

describe("makeWorkspaceVersioner", () => {
  it("sends the board once, then only when it changes, also after a restart", () => {
    const reply = makeWorkspaceVersioner();
    const first = reply({ knownVersion: "" }, board(1));
    const { version } = first as { version: string };
    expect(first).toMatchObject({ tasks: [{ title: "Card" }] });

    expect(reply({ knownVersion: version }, board(2))).toEqual({ unchanged: true, version });
    expect(makeWorkspaceVersioner()({ knownVersion: version }, board(3))).toEqual({
      unchanged: true,
      version,
    });
    expect(reply({ knownVersion: version }, board(4, "Edited"))).toMatchObject({
      tasks: [{ title: "Edited" }],
    });
  });

  it("answers an older client with the plain board", () => {
    const snapshot = board(1);
    expect(makeWorkspaceVersioner()({}, snapshot)).toBe(snapshot);
  });
});
