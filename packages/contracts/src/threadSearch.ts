import * as Schema from "effect/Schema";

import {
  IsoDateTime,
  MessageId,
  ProjectId,
  ThreadId,
  TrimmedNonEmptyString,
  TrimmedString,
} from "./baseSchemas.ts";

export const OrchestrationThreadSearchSource = Schema.Literals(["user", "assistant"]);
export type OrchestrationThreadSearchSource = typeof OrchestrationThreadSearchSource.Type;

// The server's SQLite client is synchronous and single-connection. Bound both
// scan input and response size so a search cannot monopolize that connection.
export const OrchestrationSearchThreadsInput = Schema.Struct({
  query: TrimmedString.check(Schema.isMinLength(2), Schema.isMaxLength(200)),
  limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 200 }))),
  // Omitted means relevance, so an older client keeps its order.
  sort: Schema.optionalKey(Schema.Literals(["newest", "relevance"])),
  // Filters. Omitted means no filter, so an older client still works.
  projectIds: Schema.optionalKey(Schema.Array(ProjectId).check(Schema.isMaxLength(100))),
  after: Schema.optionalKey(IsoDateTime),
  before: Schema.optionalKey(IsoDateTime),
  includeArchived: Schema.optionalKey(Schema.Boolean),
});
export type OrchestrationSearchThreadsInput = typeof OrchestrationSearchThreadsInput.Type;

const OrchestrationThreadSearchExtraMatch = Schema.Struct({
  source: OrchestrationThreadSearchSource,
  snippet: Schema.String.check(Schema.isMaxLength(240)),
  // Optional so a client still reads results from an older server.
  messageId: Schema.optionalKey(MessageId),
});

export const OrchestrationThreadSearchMatch = Schema.Struct({
  threadId: ThreadId,
  projectId: ProjectId,
  source: OrchestrationThreadSearchSource,
  snippet: Schema.String.check(Schema.isMaxLength(240)),
  messageCreatedAt: Schema.NullOr(IsoDateTime),
  messageId: Schema.optionalKey(MessageId),
  // Optional so a client still reads results from an older server.
  matchCount: Schema.optionalKey(Schema.Int),
  secondMatch: Schema.optionalKey(OrchestrationThreadSearchExtraMatch),
  thirdMatch: Schema.optionalKey(OrchestrationThreadSearchExtraMatch),
});
export type OrchestrationThreadSearchMatch = typeof OrchestrationThreadSearchMatch.Type;

export const OrchestrationSearchThreadsResult = Schema.Struct({
  matches: Schema.Array(OrchestrationThreadSearchMatch),
  // Chats that match, before the limit. Optional so a client still reads an older server.
  totalCount: Schema.optionalKey(Schema.Int),
});
export type OrchestrationSearchThreadsResult = typeof OrchestrationSearchThreadsResult.Type;

export class OrchestrationSearchThreadsError extends Schema.TaggedError<OrchestrationSearchThreadsError>()(
  "OrchestrationSearchThreadsError",
  {
    message: TrimmedNonEmptyString,
    cause: Schema.optional(Schema.Defect()),
  },
) {}
