/**
 * Explains the harness layering to every agent in every AIOS, so it edits config in the right place.
 * Facts here come from the server code: `ClaudeAdapterV2.ts` (Claude Agent SDK) and
 * `CodexAdapterV2.ts` (`codex app-server`). This text is the only copy of the rule.
 */
export const HARNESS_AWARENESS = `<harness_layers>
Leonidas is a front end. It starts each vendor's own engine as a child process and shows the result.
- Claude: Claude Agent SDK. Hooks, skills, CLAUDE.md, settings and MCP servers live in CLAUDE_CONFIG_DIR (default ~/.claude) and the project .claude folder.
- Codex: codex app-server, with its own config, skills and AGENTS.md. Neither config reaches the other engine.
- Leonidas owns app features: threads, tasks, delegation, reply format, the / menu skill folders, updates and previews. Change these in the app.
- A change that must also work in the plain CLI goes in engine config. Never copy the reply format into CLAUDE.md or AGENTS.md. After you change a hook or skill, test that it fires.
</harness_layers>`;
