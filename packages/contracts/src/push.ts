import * as Schema from "effect/Schema";

/** What the browser gives us when a phone agrees to receive alerts while the app is closed. */
export const PushSubscriptionInput = Schema.Struct({
  endpoint: Schema.String.check(Schema.isMaxLength(2048)),
  /** Remove this phone instead of adding it. */
  remove: Schema.optional(Schema.Boolean),
});
export type PushSubscriptionInput = typeof PushSubscriptionInput.Type;

export const PushKeyResult = Schema.Struct({ publicKey: Schema.String });
export type PushKeyResult = typeof PushKeyResult.Type;

export class PushError extends Schema.TaggedError<PushError>()("PushError", {
  message: Schema.String,
}) {}
