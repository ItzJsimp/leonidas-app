import * as Schema from "effect/Schema";

const HelpText = (max: number) => Schema.String.check(Schema.isMaxLength(max));

/** A Help question for a free AI. It holds no page content: only these fields leave the app. */
export const HelpAskInput = Schema.Struct({
  /** "online" uses a free online AI. "local" uses a model on this PC. */
  mode: Schema.Literals(["online", "local"]),
  question: HelpText(500),
  page: HelpText(100),
  guide: HelpText(4000),
});
export type HelpAskInput = typeof HelpAskInput.Type;

export const HelpAskResult = Schema.Struct({
  status: Schema.Literals(["answered", "not-set-up", "failed"]),
  answer: Schema.NullOr(Schema.String),
});
export type HelpAskResult = typeof HelpAskResult.Type;

/**
 * A Word help request for a free AI. "scan" finds hard words in a finished reply, "explain"
 * explains the selected `term`, "more" answers more about `term`. `text` is the reply.
 */
export const WordsAskInput = Schema.Struct({
  kind: Schema.Literals(["scan", "explain", "more"]),
  level: Schema.Literals(["new", "learning", "pro"]),
  term: HelpText(100),
  text: HelpText(8000),
});
export type WordsAskInput = typeof WordsAskInput.Type;
