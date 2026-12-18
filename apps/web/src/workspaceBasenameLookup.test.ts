import { describe, expect, it } from "vite-plus/test";

import {
  claimWorkspaceBasenameLookup,
  needsWorkspaceBasenameLookup,
  parentFolderLinkCandidates,
  pickParentFolderHit,
  pickWorkspaceBasenameMatch,
} from "./workspaceBasenameLookup";

describe("needsWorkspaceBasenameLookup", () => {
  it("flags bare filenames", () => {
    expect(needsWorkspaceBasenameLookup("ChatView.tsx")).toBe(true);
    expect(needsWorkspaceBasenameLookup("Makefile")).toBe(true);
  });

  it("leaves anything with a directory alone", () => {
    expect(needsWorkspaceBasenameLookup("apps/web/src/components/ChatView.tsx")).toBe(false);
    expect(needsWorkspaceBasenameLookup("apps\\web\\ChatView.tsx")).toBe(false);
    expect(needsWorkspaceBasenameLookup(".")).toBe(false);
    expect(needsWorkspaceBasenameLookup("..")).toBe(false);
    expect(needsWorkspaceBasenameLookup("   ")).toBe(false);
  });
});

describe("pickWorkspaceBasenameMatch", () => {
  const entries = [
    { path: "apps/web/src/components/ChatView.test.tsx", kind: "file" as const },
    { path: "apps/web/src/components/ChatView.tsx", kind: "file" as const },
  ];

  it("takes the first exact filename match, not the closest fuzzy one", () => {
    expect(pickWorkspaceBasenameMatch("ChatView.tsx", entries)).toBe(
      "apps/web/src/components/ChatView.tsx",
    );
  });

  it("ignores directories", () => {
    expect(
      pickWorkspaceBasenameMatch("components", [
        { path: "apps/web/src/components", kind: "directory" },
        { path: "apps/web/src/components/components", kind: "file" },
      ]),
    ).toBe("apps/web/src/components/components");
  });

  it("prefers the exactly-cased file over a case-only twin", () => {
    expect(
      pickWorkspaceBasenameMatch("foo.ts", [
        { path: "src/Foo.ts", kind: "file" },
        { path: "src/foo.ts", kind: "file" },
      ]),
    ).toBe("src/foo.ts");
  });

  it("falls back to case-insensitive when only the casing differs", () => {
    expect(pickWorkspaceBasenameMatch("chatview.tsx", entries)).toBe(
      "apps/web/src/components/ChatView.tsx",
    );
  });

  it("returns null when the case-insensitive fallback is ambiguous", () => {
    expect(
      pickWorkspaceBasenameMatch("FOO.ts", [
        { path: "src/Foo.ts", kind: "file" },
        { path: "src/foo.ts", kind: "file" },
      ]),
    ).toBeNull();
  });

  it("returns null when nothing matches the name", () => {
    expect(pickWorkspaceBasenameMatch("ChatView.tsx", [])).toBeNull();
    expect(
      pickWorkspaceBasenameMatch("ChatView.tsx", [
        { path: "apps/web/src/components/ChatHeader.tsx", kind: "file" },
      ]),
    ).toBeNull();
  });
});

describe("claimWorkspaceBasenameLookup", () => {
  it("keeps only the newest claim, whatever order the lookups settle in", () => {
    const first = claimWorkspaceBasenameLookup();
    const second = claimWorkspaceBasenameLookup();

    expect(second()).toBe(true);
    expect(first()).toBe(false);
  });

  it("stays valid while it is the only claim", () => {
    const only = claimWorkspaceBasenameLookup();
    expect(only()).toBe(true);
  });
});

describe("parentFolderLinkCandidates", () => {
  it("lists each parent folder of a Windows workspace, nearest first", () => {
    expect(
      parentFolderLinkCandidates("handoff-docs/x.md", "D:\\Leonidas AIOS\\projects\\leonidas-app"),
    ).toEqual([
      "D:\\Leonidas AIOS\\projects\\handoff-docs\\x.md",
      "D:\\Leonidas AIOS\\handoff-docs\\x.md",
      "D:\\handoff-docs\\x.md",
    ]);
  });

  it("lists each parent folder of a POSIX workspace and stops at the root", () => {
    expect(parentFolderLinkCandidates("docs/a b/ü.md", "/home/me/repo/app")).toEqual([
      "/home/me/repo/docs/a b/ü.md",
      "/home/me/docs/a b/ü.md",
      "/home/docs/a b/ü.md",
      "/docs/a b/ü.md",
    ]);
  });

  it("returns nothing for absolute, home, bare or empty paths", () => {
    expect(parentFolderLinkCandidates("/etc/hosts", "/home/me/repo")).toEqual([]);
    expect(parentFolderLinkCandidates("~/notes/a.md", "/home/me/repo")).toEqual([]);
    expect(parentFolderLinkCandidates("README.md", "/home/me/repo")).toEqual([]);
    expect(parentFolderLinkCandidates("  ", "/home/me/repo")).toEqual([]);
  });
});

describe("pickParentFolderHit", () => {
  const paths = ["/w/app/docs", "/w/docs", "/docs"];

  it("returns null when the workspace path exists", () => {
    expect(pickParentFolderHit(paths, [{ kind: "file" }, { kind: "file" }, null])).toBeNull();
  });

  it("returns the nearest parent hit with its kind", () => {
    expect(pickParentFolderHit(paths, [null, null, { kind: "directory" }])).toEqual({
      path: "/docs",
      kind: "directory",
    });
    expect(pickParentFolderHit(paths, [null, { kind: "file" }, { kind: "file" }])).toEqual({
      path: "/w/docs",
      kind: "file",
    });
  });

  it("returns null when nothing exists", () => {
    expect(pickParentFolderHit(paths, [null, null, null])).toBeNull();
  });
});
