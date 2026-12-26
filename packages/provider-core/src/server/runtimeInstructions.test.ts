import { describe, expect, it } from "vite-plus/test";
import { EFFICIENT_AGENT_RULES } from "./efficientAgentRules.ts";
import { LEONIDAS_RENDER_CONTRACT, LEONIDAS_REPLY_STYLE } from "./outputStandard.ts";
import {
  activeAiLevel,
  buildRuntimeInstructions,
  setAiLevelSetting,
  setSharedBrowserAccess,
} from "./runtimeInstructions.ts";
import { MAX_SKILLS_PER_TASK, SKILL_ROUTING_INSTRUCTIONS } from "./skillRouting.ts";

describe("buildRuntimeInstructions", () => {
  it("routes logged-in sites across providers only while shared access is enabled", () => {
    try {
      setSharedBrowserAccess(false);
      expect(buildRuntimeInstructions({ harness: "Codex" })).not.toContain("<shared_browser>");
      setSharedBrowserAccess(true);
      for (const harness of ["Codex", "Claude Code", "ACP"]) {
        const prompt = buildRuntimeInstructions({ harness });
        expect(prompt).toContain('profileId="leonidas-shared-browser"');
        expect(prompt).toContain("Whop course");
        expect(prompt).toContain("development servers and public pages in ordinary Preview");
        expect(prompt).toContain("Ask before any action that buys, posts, or sends");
      }
    } finally {
      setSharedBrowserAccess(false);
    }
  });
  it("tells every harness when to make a step plan and names the fallback tool", () => {
    for (const harness of ["Codex", "Claude Code", "ACP", "Antigravity"]) {
      const prompt = buildRuntimeInstructions({ harness });
      expect(prompt).toContain("<step_plan>");
      expect(prompt).toContain("3 or more steps or a long run");
      expect(prompt).toContain("Check again at each new user prompt");
      expect(prompt).toContain("leo_plan_update");
    }
  });
  it("makes an open, linked pull request the normal end of code work on every harness", () => {
    for (const harness of ["Codex", "Claude Code", "Cursor", "Grok", "Muse Code", "OpenCode"]) {
      const prompt = buildRuntimeInstructions({ harness });
      expect(prompt).toContain("Finished code work ends in an open pull request");
      expect(prompt).toContain("the user's standing request to commit, push a branch");
      expect(prompt).toContain("[PR 12](https://github.com/acme/app/pull/12)");
      expect(prompt).toContain("the project's instruction files win");
      expect(prompt).toContain("Never merge or turn on auto-merge unless the user asks");
    }
  });

  it("requires explicit registration of every PR and stack layer", () => {
    const instructions = buildRuntimeInstructions({ harness: "Codex" });
    expect(instructions).toContain("one link_pull_request per PR, full URL, every stack layer");
    expect(instructions).toContain("Host tools do not link for you");
  });

  it("asks the agent to say what finished when a wait ends", () => {
    const instructions = buildRuntimeInstructions({ harness: "Claude Code" });
    expect(instructions).toContain("<waiting_handoff>");
    expect(instructions).toContain("naming what finished and that you are carrying on");
  });

  it("adds the Ponytail rules unless the plugin already injects them", () => {
    expect(buildRuntimeInstructions({ harness: "Codex" })).toContain("<ponytail>");
    expect(buildRuntimeInstructions({ harness: "Codex", ponytailPlugin: true })).not.toContain(
      "<ponytail>",
    );
  });

  it("keeps known model and effort metadata on one line", () => {
    expect(
      buildRuntimeInstructions({
        harness: "Codex",
        model: "  custom\nmodel  ",
        reasoningEffort: " high\n",
      }),
    ).toContain("through the Codex harness, as custom model with high reasoning effort.");
  });

  it("names the model by display name and slug when they differ", () => {
    expect(
      buildRuntimeInstructions({ harness: "Codex", model: "gpt-5.4", modelName: "GPT-5.4" }),
    ).toContain("through the Codex harness, as GPT-5.4 (model slug: gpt-5.4).");
    expect(
      buildRuntimeInstructions({ harness: "Codex", model: "my-model", modelName: "my-model" }),
    ).toContain("through the Codex harness, as my-model.");
  });

  it.each([undefined, "", "auto", "default"])("omits unresolved model %s", (model) => {
    const instructions = buildRuntimeInstructions({ harness: "Cursor", model });
    expect(instructions).toContain("through the Cursor harness.");
    expect(instructions).not.toContain("reasoning effort");
  });

  it("appends the current render contract and builder output standard", () => {
    const instructions = buildRuntimeInstructions({ harness: "Codex", aiLevel: "builder" });
    expect(instructions).toContain(LEONIDAS_RENDER_CONTRACT);
    expect(instructions).toContain("<leonidas_output_standard>");
    expect(instructions).not.toContain("**Focus:**");
    expect(instructions).toContain("leo:choices");
    expect(instructions).toContain("### 🎯 TL;DR");
    expect(instructions).toContain("### ❓ Input & Decisions Needed");
    expect(instructions).toContain("</leonidas_output_standard>");
  });

  it("requires ASD-STE100 language for every provider", () => {
    for (const harness of ["Codex", "Claude Code", "Cursor"]) {
      expect(buildRuntimeInstructions({ harness })).toContain("ASD-STE100");
    }
  });
});

describe("efficient work rules", () => {
  it("reach every harness and stay under 400 tokens", () => {
    for (const harness of ["Codex", "Claude Code", "Cursor"]) {
      expect(buildRuntimeInstructions({ harness })).toContain("<efficient_work>");
    }
    expect(Math.ceil(EFFICIENT_AGENT_RULES.length / 4)).toBeLessThanOrEqual(400);
  });
});

describe("skill routing", () => {
  it("reaches every harness, caps skills per task and stays under 200 tokens", () => {
    for (const harness of ["Codex", "Claude Code", "Cursor"]) {
      const instructions = buildRuntimeInstructions({ harness });
      expect(instructions).toContain("<skill_routing>");
      expect(instructions).toContain(`at most ${MAX_SKILLS_PER_TASK} skills`);
      expect(instructions).toContain("Using <skill>: <reason");
    }
    expect(Math.ceil(SKILL_ROUTING_INSTRUCTIONS.length / 4)).toBeLessThanOrEqual(200);
  });
});

describe("user question instructions", () => {
  it("teaches the grill-style structured question flow to every harness", () => {
    const instructions = buildRuntimeInstructions({ harness: "Codex", aiLevel: "builder" });
    expect(instructions).toContain("<asking_the_user>");
    expect(instructions).toContain('end its label with " (Recommended)"');
    expect(instructions).toContain("whole frontier in one call");
  });

  it("tells every AI level to show the background in chat before it asks", () => {
    for (const aiLevel of ["new", "beginner", "comfortable", "builder"] as const) {
      const block =
        buildRuntimeInstructions({ harness: "Codex", aiLevel }).match(
          /<asking_the_user>[\s\S]*?<\/asking_the_user>/,
        )?.[0] ?? "";
      expect(block).toContain("never your thoughts, tool calls or files");
      expect(block).toContain("normal");
    }
  });

  it("keeps option descriptions short, with the same reasoning on every option", () => {
    const instructions = buildRuntimeInstructions({ harness: "Codex", aiLevel: "builder" });
    expect(instructions).toContain("at most 20 words");
    expect(instructions).toContain("Wins when:");
    expect(instructions).toContain('EVERY option uses the same form: "Why:');
    expect(instructions).not.toContain("Flips if:");
    // The old rule asked for a "full explanation", which produced 40-word blocks.
    expect(instructions).not.toContain("full explanation");
  });
});

describe("AI level", () => {
  const forLevel = (aiLevel: "new" | "beginner" | "comfortable" | "builder") =>
    buildRuntimeInstructions({ harness: "Claude Code", aiLevel });

  it("gives new, beginner, and comfortable users friendly proactive question guidance", () => {
    for (const level of ["new", "beginner", "comfortable"] as const) {
      const text = forLevel(level);
      const questionBlock = text.match(/<asking_the_user>[\s\S]*?<\/asking_the_user>/)?.[0] ?? "";
      expect(questionBlock).toContain("proactively ask 1 to 3 short multiple-choice questions");
      expect(questionBlock).toContain(
        "already clear and specific, act directly without filler questions",
      );
      expect(questionBlock).toContain("warm, everyday words");
      expect(questionBlock).toContain("1 simple sentence");
      expect(questionBlock).toContain('end its label with " (Recommended)"');
      expect(questionBlock).not.toContain("Wins when:");
      expect(questionBlock).not.toContain("Flips if:");
      expect(questionBlock).not.toContain("whole frontier in one call");
      expect(questionBlock).not.toContain("Act first and report after.");
      expect(questionBlock).not.toContain("one question per turn");
      expect(text).toContain(LEONIDAS_REPLY_STYLE);
    }
  });

  it("uses the given reply style instead of Leonidas and keeps the render contract", () => {
    const text = buildRuntimeInstructions({ harness: "Codex", replyStyle: "Reply in haiku." });
    expect(text).toContain("<reply_style>\nReply in haiku.\n</reply_style>");
    expect(text).toContain(LEONIDAS_RENDER_CONTRACT);
    expect(text).not.toContain("The reader scans.");
  });

  it("keeps the full Dock and the grill-style questions for builders", () => {
    const text = forLevel("builder");
    expect(text).toContain("### 🏁 Session Complete");
    expect(text).toContain("whole frontier in one call");
    expect(text).toContain("leo_ask_user");
    expect(text).toContain("never Antigravity's built-in ask_question");
    expect(text).not.toContain("Act first and report after.");
  });

  it("routes Antigravity and other harnesses to leo_ask_user for daily users too", () => {
    for (const level of ["new", "beginner", "comfortable"] as const) {
      const text = forLevel(level);
      expect(text).toContain("leo_ask_user");
      expect(text).toContain("never Antigravity's built-in ask_question");
    }
  });

  it("uses the install's level when none is passed, after the day-30 step up", () => {
    setAiLevelSetting("builder", "");
    expect(buildRuntimeInstructions({ harness: "Codex" })).toContain("whole frontier in one call");
    setAiLevelSetting("new", "2026-01-01");
    expect(activeAiLevel("2026-03-01")).toBe("beginner");
    setAiLevelSetting("new", "");
    expect(buildRuntimeInstructions({ harness: "Codex" })).toContain(
      "proactively ask 1 to 3 short multiple-choice questions",
    );
  });

  it("keeps every daily-user prompt no larger than the builder prompt", () => {
    for (const level of ["new", "beginner", "comfortable"] as const) {
      expect(forLevel(level).length).toBeLessThanOrEqual(forLevel("builder").length);
    }
  });
});

describe("buildRuntimeInstructions home agent block", () => {
  it("adds the Home block last, and nothing for a plain chat", () => {
    const block = "<home_agent>\nYou are the Home chat.\n</home_agent>";
    const home = buildRuntimeInstructions({ harness: "Claude Code", homeAgent: block });
    expect(
      buildRuntimeInstructions({ harness: "Claude Code", projectContext: "<project_folder>x" }),
    ).toContain("\n\n<project_folder>x");
    expect(home.endsWith(block)).toBe(true);
    expect(buildRuntimeInstructions({ harness: "Claude Code" })).not.toContain("<home_agent>");
  });
});
