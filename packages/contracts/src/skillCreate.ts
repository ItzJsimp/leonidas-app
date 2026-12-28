/** New skill: the agent drafts a skill from one sentence, then the server writes its SKILL.md. */
import * as Schema from "effect/Schema";

export class SkillCreateError extends Schema.TaggedError<SkillCreateError>()("SkillCreateError", {
  message: Schema.String,
}) {}

const Sentence = Schema.String.check(Schema.isMaxLength(1_024));

export const SkillDraft = Schema.Struct({
  name: Schema.String.check(Schema.isMaxLength(64)),
  /** What the skill does, in one sentence. */
  does: Sentence,
  /** When an engine should load it. */
  useWhen: Sentence,
  job: Schema.String.check(Schema.isMaxLength(32)),
  steps: Schema.Array(Schema.String.check(Schema.isMaxLength(500))).check(Schema.isMaxLength(20)),
});
export type SkillDraft = typeof SkillDraft.Type;

export const SkillDraftInput = Schema.Struct({
  cwd: Schema.String,
  /** What the user wants. On a revision: what to change. */
  request: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(2_000)),
  currentDraft: Schema.optionalKey(SkillDraft),
});
export type SkillDraftInput = typeof SkillDraftInput.Type;

export const SkillSaveInput = Schema.Struct({
  /** The project root. Only read when `scope` is `project`. */
  cwd: Schema.String,
  /** `project` writes into this project's skill folders, `user` into every engine's own folder. */
  scope: Schema.Literals(["project", "user"]),
  skill: SkillDraft,
});
export type SkillSaveInput = typeof SkillSaveInput.Type;

export const SkillSaveResult = Schema.Struct({
  /** Every SKILL.md the server wrote, one per engine folder. */
  paths: Schema.Array(Schema.String),
});
export type SkillSaveResult = typeof SkillSaveResult.Type;
