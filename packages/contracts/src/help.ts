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
