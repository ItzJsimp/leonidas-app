import { describe, expect, it } from "vite-plus/test";
import {
  basenameOfPath,
  extractComposerKeyterms,
  isComposerCaptureEligible,
  shouldCommitCapturedTranscript,
  spliceDraftText,
  type FocusElementLike,
} from "./composerCapture.logic";

function el(
  tagName: string,
  opts: {
    contentEditable?: string | null;
    isContentEditable?: boolean;
    role?: string | null;
    matchesClosest?: boolean;
  } = {},
): FocusElementLike {
  return {
    tagName,
    isContentEditable: opts.isContentEditable ?? false,
    getAttribute: (name: string) => {
      if (name === "contenteditable") return opts.contentEditable ?? null;
      if (name === "role") return opts.role ?? null;
      return null;
    },
    closest: () => (opts.matchesClosest ? {} : null),
  };
}

describe("isComposerCaptureEligible", () => {
  it("claims when window is focused on body or inside composer", () => {
    const inside = el("DIV", { isContentEditable: true });
    const composerRoot = { contains: (node: unknown) => node === inside };
    expect(isComposerCaptureEligible(inside, composerRoot, true)).toBe(true);
    expect(isComposerCaptureEligible(el("BODY"), composerRoot, true)).toBe(true);
    expect(isComposerCaptureEligible(el("BUTTON"), composerRoot, true)).toBe(true);
  });

  it("releases on blur or when focus is in another editable, terminal, or preview", () => {
    const composerRoot = { contains: () => false };
    expect(isComposerCaptureEligible(el("BODY"), composerRoot, false)).toBe(false);
    expect(isComposerCaptureEligible(el("INPUT"), composerRoot, true)).toBe(false);
    expect(isComposerCaptureEligible(el("TEXTAREA"), composerRoot, true)).toBe(false);
    expect(
      isComposerCaptureEligible(el("DIV", { isContentEditable: true }), composerRoot, true),
    ).toBe(false);
    expect(isComposerCaptureEligible(el("DIV", { role: "textbox" }), composerRoot, true)).toBe(
      false,
    );
    expect(isComposerCaptureEligible(el("DIV", { matchesClosest: true }), composerRoot, true)).toBe(
      false,
    );
    expect(isComposerCaptureEligible(el("WEBVIEW"), composerRoot, true)).toBe(false);
  });
});

describe("extractComposerKeyterms", () => {
  it("extracts project name, non-default branch, and @-mentioned file names", () => {
    expect(
      extractComposerKeyterms({
        projectName: "leonidas-app",
        gitBranch: "task/live-scribe-composer",
        prompt:
          "Check @apps/web/src/components/ChatComposer.tsx and @services/scribe-engine/src/ws.rs",
      }),
    ).toEqual([
      "leonidas-app",
      "task/live-scribe-composer",
      "live-scribe-composer",
      "ChatComposer.tsx",
      "ChatComposer",
      "ws.rs",
      "ws",
    ]);
  });

  it("skips generic main branch and deduplicates case-insensitively", () => {
    expect(
      extractComposerKeyterms({
        projectName: "Leonidas",
        gitBranch: "main",
        prompt: "Look at @leonidas.ts",
      }),
    ).toEqual(["Leonidas", "leonidas.ts"]);
  });

  it("parses Windows and POSIX basenames", () => {
    expect(basenameOfPath("C:\\lcw\\leonidas-app\\")).toBe("leonidas-app");
    expect(basenameOfPath("/Users/dev/project")).toBe("project");
  });
});

describe("spliceDraftText", () => {
  it("splices at saved offset with clean spacing", () => {
    expect(spliceDraftText("Hello world", 5, "beautiful")).toBe("Hello beautiful world");
    expect(spliceDraftText("", 0, "hello")).toBe("hello ");
    expect(spliceDraftText("Start", null, "finish.")).toBe("Start finish. ");
  });
});

describe("shouldCommitCapturedTranscript", () => {
  it("commits new takes after a stream resubscribe resets transcriptSeq back to 1", () => {
    const prev = { seq: 5, at: "2026-12-18T01:00:05.000Z" };
    expect(
      shouldCommitCapturedTranscript(prev, {
        seq: 1,
        at: "2026-12-18T01:05:00.000Z",
        captureTarget: "env:t1",
        transcript: "After reconnect",
      }),
    ).toBe(true);
  });

  it("blocks duplicate commit for the same take across split panes or remounts", () => {
    const prev = { seq: 1, at: "2026-12-18T01:05:00.000Z" };
    expect(
      shouldCommitCapturedTranscript(prev, {
        seq: 1,
        at: "2026-12-18T01:05:00.000Z",
        captureTarget: "env:t1",
        transcript: "After reconnect",
      }),
    ).toBe(false);
  });

  it("commits consecutive takes even if identical text or timestamp has higher seq", () => {
    const prev = { seq: 1, at: "t" };
    expect(
      shouldCommitCapturedTranscript(prev, {
        seq: 2,
        at: "t",
        captureTarget: "env:t1",
        transcript: "Repeat me",
      }),
    ).toBe(true);
  });

  it("ignores empty or uncaptured transcripts", () => {
    expect(
      shouldCommitCapturedTranscript(undefined, {
        seq: 1,
        at: "t",
        captureTarget: null,
        transcript: "hello",
      }),
    ).toBe(false);
    expect(
      shouldCommitCapturedTranscript(undefined, {
        seq: 0,
        at: "t",
        captureTarget: "env:t1",
        transcript: "hello",
      }),
    ).toBe(false);
  });
});
