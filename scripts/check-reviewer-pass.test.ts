import { describe, expect, it } from "vite-plus/test";
import { unreviewedAgentCommits } from "./check-reviewer-pass.ts";

const commit = (subject: string, body: string) => ({ subject, body });

describe("unreviewedAgentCommits (Q1)", () => {
  it("rejects an agent commit with no pass and not stop-at-review", () => {
    expect(unreviewedAgentCommits([commit("a", "Agent-Authored: builder")])).toEqual(["a"]);
    expect(
      unreviewedAgentCommits([commit("b", "Agent-Authored: builder\nAutonomy: full-finish")]),
    ).toEqual(["b"]);
  });
  it("lets through a Reviewer pass, a stop-at-review card and human commits", () => {
    expect(
      unreviewedAgentCommits([commit("a", "Agent-Authored: builder\nReviewer-Pass: rev")]),
    ).toEqual([]);
    expect(
      unreviewedAgentCommits([commit("b", "Agent-Authored: builder\nAutonomy: stop-at-review")]),
    ).toEqual([]);
    expect(unreviewedAgentCommits([commit("c", "plain")])).toEqual([]);
  });
});
