import { describe, expect, it } from "@effect/vitest";

import {
  buildDigestPrompt,
  buildDigestState,
  buildLightSeedPreface,
  decodeDigestState,
  extractiveDigest,
  makeCallLimiter,
  renderTurns,
  stripSecrets,
  tailTurns,
} from "./ThreadDigest.ts";

// Built at run time so the public repo holds no secret-looking literal.
const OPENAI_LIKE = ["sk", "-abcdefghijklmnopqrstuvwx"].join("");
const GITHUB_LIKE = ["ghp", "_abcdefghijklmnopqrstuvwxyz0123"].join("");
const BEARER_LIKE = ["Bearer", " abcdefghijklmnopqrstuvwxyz"].join("");
const AWS_LIKE = ["AKIA", "ABCDEFGHIJKLMNOP"].join("");
const PEM_START = ["-----BEGIN PRIV", "ATE KEY-----"].join("");
const PEM_END = ["-----END PRIV", "ATE KEY-----"].join("");

describe("stripSecrets", () => {
  it("removes keys, tokens and key=value secrets", () => {
    const text = [
      `key ${OPENAI_LIKE} used`,
      `token ${GITHUB_LIKE} here`,
      `Authorization: ${BEARER_LIKE}`,
      `OPENROUTER_API_${"KEY"}=or-verysecretvalue123`,
      'password: "hunter2hunter2"',
      AWS_LIKE,
      `${PEM_START}\nabc\n${PEM_END}`,
    ].join("\n");
    const out = stripSecrets(text);
    for (const leaked of [
      "sk-abc",
      "ghp_abc",
      "abcdefghijklmnopqrstuvwxyz",
      "verysecret",
      "hunter2",
      "AKIAABC",
      "BEGIN PRIVATE",
    ])
      expect(out).not.toContain(leaked);
    expect(out).toContain("[secret removed]");
  });

  it("keeps ordinary text, paths and short words", () => {
    const text = "Edit apps/server/src/server.ts and set the token count to 5.";
    expect(stripSecrets(text)).toBe(text);
  });
});

describe("renderTurns", () => {
  it("labels roles, skips empty messages and strips secrets", () => {
    const out = renderTurns([
      { role: "user", text: `use ${OPENAI_LIKE}` },
      { role: "assistant", text: "   " },
      { role: "assistant", text: "Done." },
    ]);
    expect(out).toBe("User: use [secret removed]\n\nAssistant: Done.");
  });

  it("clips a long message to its head and tail", () => {
    const out = renderTurns([{ role: "user", text: `A${"x".repeat(10_000)}Z` }]);
    expect(out.length).toBeLessThan(4_200);
    expect(out).toContain("[...cut...]");
    expect(out.startsWith("User: A")).toBe(true);
    expect(out.endsWith("Z")).toBe(true);
  });
});

describe("buildDigestPrompt", () => {
  it("includes the previous digest and the new turns", () => {
    const prompt = buildDigestPrompt({
      previous: "Goal: ship keep-warm.",
      newTurns: "User: next?",
    });
    expect(prompt).toContain("PREVIOUS DIGEST:\nGoal: ship keep-warm.");
    expect(prompt).toContain("NEW TURNS:\nUser: next?");
  });

  it("marks a first digest", () => {
    expect(buildDigestPrompt({ previous: null, newTurns: "User: hi" })).toContain("(none yet)");
  });
});

describe("extractiveDigest", () => {
  it("joins previous and new turns and keeps only the newest 8000 characters", () => {
    expect(extractiveDigest({ previous: "old", newTurns: "new" })).toBe(
      "old" + String.fromCharCode(10).repeat(2) + "new",
    );
    const long = extractiveDigest({ previous: "a".repeat(9_000), newTurns: "END" });
    expect(long.length).toBe(8_000);
    expect(long.endsWith("END")).toBe(true);
  });
});

describe("makeCallLimiter", () => {
  it("caps calls per minute and per day, then frees them as time passes", () => {
    const allow = makeCallLimiter(2, 3);
    expect([allow(0), allow(1), allow(2)]).toEqual([true, true, false]);
    expect(allow(60_001)).toBe(true);
    expect(allow(120_000)).toBe(false);
    expect(allow(86_400_001)).toBe(true);
  });
});

describe("buildDigestState", () => {
  it("lists background tasks, drops repeated files and caps each list at 50", () => {
    const state = buildDigestState({
      interactionMode: "plan",
      runtimeMode: "full-access",
      todos: [{ text: "Write test", status: "running" }],
      pendingRequestKinds: ["command_approval"],
      backgroundTasks: [{ kind: "command", description: "dev server" }, { kind: "subagent" }],
      changedFiles: ["a.ts", "b.ts", "a.ts", ...Array.from({ length: 60 }, (_, i) => `f${i}.ts`)],
    });
    expect(state.interactionMode).toBe("plan");
    expect(state.backgroundTasks).toEqual(["command: dev server", "subagent"]);
    expect(state.changedFiles).toHaveLength(50);
    expect(state.changedFiles.at(-1)).toBe("f59.ts");
  });
});

describe("tailTurns", () => {
  const messages = ["one", "two", "three"].map((text) => ({ role: "user", text }));
  it("keeps whole newest messages in order within the budget", () => {
    const join = (...parts: string[]) => parts.join(String.fromCharCode(10).repeat(2));
    expect(tailTurns(messages, 1_000)).toBe(join("User: one", "User: two", "User: three"));
    expect(tailTurns(messages, 25)).toBe(join("User: two", "User: three"));
  });
  it("always keeps the newest message, even over budget", () => {
    expect(tailTurns(messages, 1)).toBe("User: three");
  });
});

describe("light fork seed", () => {
  const state = buildDigestState({
    interactionMode: "plan",
    runtimeMode: "full-access",
    todos: [{ text: "Write test", status: "running" }],
    pendingRequestKinds: [],
    backgroundTasks: [{ kind: "command", description: "dev server" }],
    changedFiles: ["a.ts"],
  });

  it("names the source thread and the search tool, and lists the state", () => {
    const text = buildLightSeedPreface({ sourceThreadId: "t-1", digest: "Old facts", state });
    expect(text).toContain('threadId "t-1"');
    expect(text).toContain("leo_thread_log_search");
    expect(text).toContain("Old facts");
    expect(text).toContain("[running] Write test");
    expect(text).toContain("command: dev server");
    expect(text).toContain("Read a file again before you edit it");
  });

  it("works with no digest and no state", () => {
    const text = buildLightSeedPreface({ sourceThreadId: "t-1", digest: null, state: null });
    expect(text).not.toContain("Digest of older turns");
    expect(text).not.toContain("State when the thread stopped");
  });

  it("decodes a stored state block and ignores a bad one", () => {
    const stored = JSON.stringify(state);
    expect(decodeDigestState(stored)).toEqual(state);
    expect(decodeDigestState("{}")).toBeNull();
    expect(decodeDigestState(null)).toBeNull();
  });
});
