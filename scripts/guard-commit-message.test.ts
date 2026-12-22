import { describe, expect, it } from "@effect/vitest";

import { messageProblems, unprovenDoop, unprovenPhoneUi } from "./guard-commit-message.ts";

describe("unprovenDoop", () => {
  const screen = "apps/web/src/components/chat/ChatComposer.tsx";

  it("names a screen file when the trailer is missing or says nothing", () => {
    expect(unprovenDoop("fix(chat): x", [screen])).toEqual([screen]);
    expect(unprovenDoop("fix(chat): x\n\nDoop: updated", [screen])).toEqual([screen]);
  });

  it("passes with either trailer, and ignores tests and merges", () => {
    for (const proof of ["updated MJ2ukUgbs-, new tray row", "not needed, only types moved"])
      expect(unprovenDoop(`fix(chat): x\n\nDoop: ${proof}`, [screen])).toEqual([]);
    const test = "apps/web/src/components/chat/ChatComposer.test.tsx";
    expect(unprovenDoop("fix(chat): x", [test])).toEqual([]);
    expect(unprovenDoop("Merge branch 'a' into main", [screen])).toEqual([]);
  });
});

const good = "Added a Guardrails table to new projects, so agents log hooks and lint rules.";

describe("messageProblems", () => {
  it("passes a visible fix with a plain note", () => {
    expect(messageProblems(`fix(chat): keep the draft\n\nRelease-Note: ${good}`, ".")).toEqual([]);
  });

  it("fails a note that is too long, as the merge queue would", () => {
    const long = `${good} It also covers every project in the whole workspace.`;
    const problems = messageProblems(`fix(chat): keep the draft\n\nRelease-Note: ${long}`, ".");
    expect(problems.join(" ")).toContain("use 8 to 18 words");
  });

  it("fails a visible fix with no note", () => {
    expect(messageProblems("fix(chat): keep the draft", ".")).toHaveLength(1);
  });

  it("lets internal work, a none note, a merge and comment lines through", () => {
    expect(messageProblems("docs(guardrails): fix a count", ".")).toEqual([]);
    expect(messageProblems("fix(ci): x\n\nRelease-Note: none", ".")).toEqual([]);
    expect(messageProblems("Merge branch 'a' into main", ".")).toEqual([]);
    expect(messageProblems("# only a comment", ".")).toEqual([]);
  });
});

it("fails a none note on a visible subject, as the merge queue would", () => {
  const problems = messageProblems("fix(chat): x\n\nRelease-Note: none", ".");
  expect(problems.join(" ")).toContain("does not count for feat or fix commits");
});

describe("unprovenPhoneUi", () => {
  const screen = "apps/web/src/components/chat/ChatComposer.tsx";

  it("names a screen file when the trailer is missing or says nothing", () => {
    expect(unprovenPhoneUi("fix(chat): x", [screen])).toEqual([screen]);
    const empty = "fix(chat): x\n\nPhone-Web: checked\nRelease-Note: none at all here";
    expect(unprovenPhoneUi(empty, [screen])).toEqual([screen]);
    const noWidth = "fix(chat): x\n\nPhone-Web: checked, the menu opens fine";
    expect(unprovenPhoneUi(noWidth, [screen])).toEqual([screen]);
  });

  it("passes with either trailer", () => {
    for (const proof of [
      "checked at 390 px, the mic stays in view",
      "not needed, only types moved",
    ])
      expect(unprovenPhoneUi(`fix(chat): x\n\nPhone-Web: ${proof}`, [screen])).toEqual([]);
  });

  it("ignores files that a phone never draws, and merges", () => {
    const others = [
      "apps/web/src/components/chat/ChatComposer.test.tsx",
      "apps/web/src/components/DesktopUpdateCoordinator.tsx",
      "apps/web/src/state/scribe.ts",
      "apps/mobile/src/Home.tsx",
    ];
    expect(unprovenPhoneUi("fix(chat): x", others)).toEqual([]);
    expect(unprovenPhoneUi("Merge branch 'a' into main", [screen])).toEqual([]);
  });
});
