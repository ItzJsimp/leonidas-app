/**
 * Context level of a delegated child. A raw child starts with only the sent
 * message: no instruction files, no skills, no reply-style standard. It is a
 * lean persona (ADR-0082) with a fixed prompt and a short tool list.
 * Only Claude honors it. Codex always loads AGENTS.md, so raw is refused there.
 */
import type {
  OrchestrationV2ThreadPersona,
  OrchestratorMcpDelegateTaskInput,
} from "@t3tools/contracts";

export const RAW_CHILD_DEFAULT_TOOLS: ReadonlyArray<string> = ["Read", "Grep", "Glob"];

export const RAW_CHILD_PROMPT =
  "You are a bounded worker. Do only the task in the user message. Read a file only when the task names it or needs it. " +
  "Reply with the result in as few words as the task allows. " +
  "If the message lacks context you need, reply with `NEEDS_CONTEXT:` and one line naming what is missing.";

export type DelegateContextDecision =
  | { readonly kind: "full" }
  | { readonly kind: "raw"; readonly persona: OrchestrationV2ThreadPersona }
  | { readonly kind: "error"; readonly message: string };

export function resolveDelegateContext(input: {
  readonly request: Pick<
    OrchestratorMcpDelegateTaskInput,
    "context" | "tools" | "subagent" | "isolation" | "role" | "workspaceStrategy"
  >;
  /** Provider driver of the resolved target, for example `claudeAgent`. */
  readonly driver: string;
}): DelegateContextDecision {
  const { request, driver } = input;
  const requested = request.context ?? "auto";
  if (requested === "full") return { kind: "full" };
  if (requested === "raw" && request.subagent !== undefined) {
    return {
      kind: "error",
      message: `context "raw" cannot combine with subagent "${request.subagent}": a subagent already starts lean. Drop one of them.`,
    };
  }
  if (requested === "auto") {
    const heavy =
      request.subagent !== undefined ||
      request.isolation === "worktree" ||
      request.workspaceStrategy !== undefined ||
      request.role === "implementation";
    if (heavy || driver !== "claudeAgent") return { kind: "full" };
  }
  if (driver !== "claudeAgent") {
    return {
      kind: "error",
      message:
        'context "raw" works on Claude children only: other engines load their own instruction files. Use context "full" or pick a Claude target.',
    };
  }
  return {
    kind: "raw",
    persona: {
      name: "raw",
      systemPrompt: RAW_CHILD_PROMPT,
      tools: request.tools ?? RAW_CHILD_DEFAULT_TOOLS,
      canSpawn: false,
      raw: true,
    },
  };
}
