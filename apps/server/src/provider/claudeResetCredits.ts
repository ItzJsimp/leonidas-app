/**
 * Claude banked resets (the CLI's `cedar_ember` program). The CLI reads the
 * grants from the OAuth usage endpoint and claims one against the
 * organization; this module does the same with the credentials the CLI keeps
 * in its config directory. macOS keeps them in the keychain, so there the
 * feature is not offered.
 *
 * @module provider/claudeResetCredits
 */
import type { SDKControlGetUsageResponse } from "@anthropic-ai/claude-agent-sdk";
import type {
  ProviderConsumeResetCreditOutcome,
  ServerProviderResetCredits,
} from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Clock from "effect/Clock";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import { claudeUsageResponseToLimits } from "./claudeUsageLimits.ts";

type ClaudeUsageResponse = Pick<
  SDKControlGetUsageResponse,
  "rate_limits_available" | "rate_limits"
>;

const API_BASE = "https://api.anthropic.com";
const PROGRAM = "cedar_ember";
const GRANT_ID = /^[a-z0-9_-]{1,40}$/;
const REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;
const COMPLETE_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

const Credentials = Schema.Struct({
  claudeAiOauth: Schema.optional(Schema.Struct({ accessToken: Schema.optional(Schema.String) })),
});
const Config = Schema.Struct({
  oauthAccount: Schema.optional(
    Schema.Struct({ organizationUuid: Schema.optional(Schema.String) }),
  ),
});
const SavedUsage = Schema.Struct({
  cachedUsageUtilization: Schema.optional(
    Schema.NullOr(Schema.Struct({ fetchedAtMs: Schema.Finite })),
  ),
});
const Grant = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(GRANT_ID)),
  resets_left: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
  ends_at: Schema.optional(Schema.NullOr(Schema.String)),
  paused: Schema.optional(Schema.Boolean),
  usable_now: Schema.optional(Schema.Boolean),
});
const decodeGrant = Schema.decodeUnknownOption(Grant);
const CedarEmber = Schema.Struct({
  eligible: Schema.Boolean,
  grants: Schema.optional(Schema.Array(Schema.Unknown)),
  next_grant_id: Schema.optional(Schema.NullOr(Schema.String)),
});
const UsageResponse = Schema.Struct({
  cedar_ember: Schema.optional(Schema.NullOr(Schema.Unknown)),
});
const decodeCedarEmber = Schema.decodeUnknownOption(CedarEmber);
const ClaimResponse = Schema.Struct({
  result: Schema.Literals([
    "reset",
    "already_used",
    "not_limited",
    "cooldown",
    "ineligible",
    "unavailable",
  ]),
});

const RESET_CREDIT_FAILURES = {
  malformedCredit: "Claude returned a malformed reset credit.",
  loginUnreadable: "Claude could not read its login.",
  accountUnreadable: "Claude could not read its account.",
  signedOut: "Sign in to Claude again to redeem resets.",
  rateLimited: "Claude is rate limiting resets. Try again soon.",
  coolingDown: "Claude resets are cooling down. Try again later.",
  unconfirmed:
    "Claude could not confirm the reset. If you are still limited in a moment, try again.",
  requestFailed: "Claude could not redeem the reset.",
} as const;

class ClaudeResetCreditError extends Schema.TaggedError<ClaudeResetCreditError>()(
  "ClaudeResetCreditError",
  {
    reason: Schema.Literals(
      Object.keys(RESET_CREDIT_FAILURES) as Array<keyof typeof RESET_CREDIT_FAILURES>,
    ),
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return RESET_CREDIT_FAILURES[this.reason];
  }
}

const isClaudeResetCreditError = Schema.is(ClaudeResetCreditError);

/**
 * An unanswered or unconfirmed claim retries with the same request id.
 */
export const isSettledClaudeResetCreditFailure = (error: unknown) =>
  isClaudeResetCreditError(error) &&
  error.reason !== "requestFailed" &&
  error.reason !== "unconfirmed";

const isFutureTimestamp = (value: string, nowMs: number) => {
  if (!COMPLETE_TIMESTAMP.test(value)) return false;
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return (
    Date.parse(value) > nowMs && Date.UTC(year!, month! - 1, day!) <= Date.UTC(year!, month!, 0)
  );
};

export function claudeResetCreditsToContract(
  block: unknown,
  nowMs: number,
): ServerProviderResetCredits | undefined {
  const parsed = decodeCedarEmber(block);
  if (Option.isNone(parsed) || !parsed.value.eligible) return undefined;
  const live = (parsed.value.grants ?? [])
    .flatMap((raw) => Option.toArray(decodeGrant(raw)))
    .filter(
      (grant) =>
        !grant.paused &&
        grant.usable_now &&
        (grant.ends_at == null || isFutureTimestamp(grant.ends_at, nowMs)),
    );
  const next = live.find((grant) => grant.id === parsed.value.next_grant_id);
  const nextExpiresAt = next?.ends_at ? DateTime.make(next.ends_at) : Option.none();
  return {
    availableCount: next ? live.reduce((sum, grant) => sum + grant.resets_left, 0) : 0,
    ...(Option.isSome(nextExpiresAt)
      ? { nextExpiresAt: DateTime.formatIso(nextExpiresAt.value) }
      : {}),
    ...(next ? { nextCreditId: next.id } : {}),
  };
}

const readJson = Effect.fn("claudeResetCredits.readJson")(function* <S extends Schema.Top>(
  schema: S,
  file: string,
) {
  const fs = yield* FileSystem.FileSystem;
  return yield* fs.readFileString(file).pipe(
    Effect.catchTags({
      PlatformError: (error) =>
        error.reason._tag === "NotFound" ? Effect.succeed("{}") : Effect.fail(error),
    }),
    Effect.flatMap(Schema.decodeEffect(Schema.fromJsonString(schema))),
  );
});

const readAccessToken = Effect.fn("claudeResetCredits.readAccessToken")(function* (
  configDir: string,
) {
  if ((yield* HostProcess.Platform) === "darwin") return undefined;
  const path = yield* Path.Path;
  const credentials = yield* readJson(Credentials, path.join(configDir, ".credentials.json"));
  return credentials.claudeAiOauth?.accessToken?.trim() || undefined;
});

const withClaudeHeaders = (token: string, version: string) =>
  HttpClientRequest.setHeaders({
    authorization: `Bearer ${token}`,
    "anthropic-beta": "oauth-2025-04-20",
    "user-agent": `claude-cli/${version} (external, cli)`,
  });

export const readClaudeResetCredits = Effect.fn("readClaudeResetCredits")(
  function* (configDir: string, version: string) {
    if (claudeUsageRetryAt(configDir, yield* Clock.currentTimeMillis) !== undefined) {
      return undefined;
    }
    const token = yield* readAccessToken(configDir);
    if (!token) return undefined;
    const client = yield* HttpClient.HttpClient;
    const response = yield* client.execute(
      HttpClientRequest.get(`${API_BASE}/api/oauth/usage`, {
        urlParams: { cedar_ember: "1", skip_spend: "1" },
      }).pipe(withClaudeHeaders(token, version)),
    );
    if (yield* holdAfterRateLimit(configDir, response)) return undefined;
    const body = yield* HttpClientResponse.schemaBodyJson(UsageResponse)(
      yield* HttpClientResponse.filterStatusOk(response),
    );
    return claudeResetCreditsToContract(
      body.cedar_ember,
      DateTime.toEpochMillis(yield* DateTime.now),
    );
  },
  Effect.timeout("10 seconds"),
  Effect.orElseSucceed(() => undefined),
);

/**
 * The subscription windows straight from the usage endpoint the CLI itself
 * reads, for a login whose SDK `get_usage` came back empty (rate limited, or
 * no message sent yet in this session). Same shape as the SDK's `rate_limits`.
 * Any failure reads as "unknown" and the caller keeps its own answer.
 */
/** Fallback wait after a 429 with no usable `Retry-After`. */
const USAGE_RETRY_DEFAULT_MS = 5 * 60_000;
const USAGE_RETRY_MIN_MS = 30_000;
const USAGE_RETRY_MAX_MS = 30 * 60_000;

/** Per login: the earliest time the usage endpoint may be asked again after a 429. */
const usageRetryAt = new Map<string, number>();

/**
 * `Retry-After` is whole seconds or an HTTP date. Anything unreadable gets the
 * default wait, and every wait stays between 30 seconds and 30 minutes so one
 * odd header can neither hammer the endpoint nor lock it out for hours.
 */
export function parseRetryAfterMs(header: string | undefined, now: number): number {
  const value = header?.trim();
  let waitMs = USAGE_RETRY_DEFAULT_MS;
  if (value) {
    if (/^\d+$/.test(value)) waitMs = Number(value) * 1000;
    else {
      const at = Date.parse(value);
      if (Number.isFinite(at)) waitMs = at - now;
    }
  }
  return Math.min(Math.max(waitMs, USAGE_RETRY_MIN_MS), USAGE_RETRY_MAX_MS);
}

/** ISO time of the next allowed usage read for this login, or undefined when none is waiting. */
export function claudeUsageRetryAt(configDir: string, now: number): string | undefined {
  const at = usageRetryAt.get(configDir);
  if (at === undefined) return undefined;
  if (at <= now) {
    usageRetryAt.delete(configDir);
    return undefined;
  }
  return DateTime.formatIso(DateTime.makeUnsafe(at));
}

/** True after a 429. Both usage reads share one endpoint, so the wait holds both. */
const holdAfterRateLimit = Effect.fnUntraced(function* (
  configDir: string,
  response: HttpClientResponse.HttpClientResponse,
) {
  if (response.status !== 429) return false;
  const now = yield* Clock.currentTimeMillis;
  usageRetryAt.set(configDir, now + parseRetryAfterMs(response.headers["retry-after"], now));
  return true;
});

/** A refresh the user asked for ignores the wait and asks the endpoint once more. */
export function clearClaudeUsageRetry(configDir: string): void {
  usageRetryAt.delete(configDir);
}

/**
 * The subscription windows straight from the usage endpoint the CLI itself
 * reads, for a login whose SDK `get_usage` came back empty (rate limited, or
 * no message sent yet in this session). Same shape as the SDK's `rate_limits`.
 * Any failure reads as "unknown" and the caller keeps its own answer. After a
 * 429 the endpoint is left alone until its `Retry-After` time passes.
 */
export const readClaudeOauthUsage = Effect.fn("readClaudeOauthUsage")(
  function* (configDir: string, version: string) {
    if (claudeUsageRetryAt(configDir, yield* Clock.currentTimeMillis) !== undefined) {
      return undefined;
    }
    const token = yield* readAccessToken(configDir);
    if (!token) return undefined;
    const client = yield* HttpClient.HttpClient;
    const response = yield* client.execute(
      HttpClientRequest.get(`${API_BASE}/api/oauth/usage`, {
        urlParams: { skip_spend: "1" },
      }).pipe(withClaudeHeaders(token, version)),
    );
    if (yield* holdAfterRateLimit(configDir, response)) return undefined;
    const body = yield* HttpClientResponse.schemaBodyJson(Schema.Unknown)(
      yield* HttpClientResponse.filterStatusOk(response),
    );
    usageRetryAt.delete(configDir);
    if (typeof body !== "object" || body === null) return undefined;
    const usage = { rate_limits_available: true, rate_limits: body } as ClaudeUsageResponse;
    // A body with no limit windows is no reading; it must not replace the SDK's reading.
    const { limits } = claudeUsageResponseToLimits({ response: usage, checkedAt: "" });
    return limits.windows.length > 0 ? usage : undefined;
  },
  Effect.timeout("10 seconds"),
  Effect.orElseSucceed(() => undefined),
);

/** The CLI keeps the account record beside its settings, or in the home directory by default. */
/** The organization the login is signed in to; one email can belong to several. */
export const readClaudeOrganizationId = (accountConfigPath: string) =>
  readJson(Config, accountConfigPath).pipe(
    Effect.map((config) => config.oauthAccount?.organizationUuid?.trim() || undefined),
    Effect.orElseSucceed(() => undefined),
  );

/**
 * When the CLI fetched the usage it saved. `get_usage` hands back that saved copy, with no
 * mark, when the usage endpoint refuses a read.
 */
export const readClaudeUsageFetchedAt = (accountConfigPath: string) =>
  readJson(SavedUsage, accountConfigPath).pipe(
    Effect.map((config) => config.cachedUsageUtilization?.fetchedAtMs),
    Effect.orElseSucceed(() => undefined),
  );

export const claudeAccountConfigPath = Effect.fn("claudeAccountConfigPath")(function* (
  configDir: string | undefined,
) {
  const path = yield* Path.Path;
  return configDir
    ? path.join(configDir, ".claude.json")
    : path.join(yield* HostProcess.HomeDirectory, ".claude.json");
});

const CLAIM_OUTCOMES = {
  reset: "reset",
  not_limited: "nothingToReset",
  already_used: "alreadyRedeemed",
  ineligible: "noCredit",
} as const satisfies Record<string, ProviderConsumeResetCreditOutcome>;

/**
 * `requestId` is the idempotency key: a retry with the same id is the same
 * claim.
 */
export const consumeClaudeResetCredit = Effect.fn("consumeClaudeResetCredit")(function* (input: {
  readonly configDir: string;
  readonly accountConfigPath: string;
  readonly version: string;
  readonly grantId: string;
  readonly requestId: string;
}) {
  if (!GRANT_ID.test(input.grantId) || !REQUEST_ID.test(input.requestId)) {
    return yield* new ClaudeResetCreditError({ reason: "malformedCredit" });
  }
  const token = yield* readAccessToken(input.configDir).pipe(
    Effect.mapError((cause) => new ClaudeResetCreditError({ reason: "loginUnreadable", cause })),
  );
  const config = yield* readJson(Config, input.accountConfigPath).pipe(
    Effect.mapError((cause) => new ClaudeResetCreditError({ reason: "accountUnreadable", cause })),
  );
  const organization = config.oauthAccount?.organizationUuid?.trim();
  if (!token || !organization) {
    return yield* new ClaudeResetCreditError({ reason: "signedOut" });
  }
  const client = yield* HttpClient.HttpClient;
  const response = yield* client
    .execute(
      HttpClientRequest.post(
        new URL(
          `/api/organizations/${encodeURIComponent(organization)}/reset_rate_limits`,
          API_BASE,
        ),
      ).pipe(
        withClaudeHeaders(token, input.version),
        HttpClientRequest.bodyJsonUnsafe({
          program: PROGRAM,
          grant_id: input.grantId,
          request_id: input.requestId,
        }),
      ),
    )
    .pipe(
      Effect.timeout("25 seconds"),
      Effect.mapError((cause) => new ClaudeResetCreditError({ reason: "requestFailed", cause })),
    );
  if (response.status === 429) {
    return yield* new ClaudeResetCreditError({ reason: "rateLimited" });
  }
  if (response.status === 401 || response.status === 403) {
    return yield* new ClaudeResetCreditError({ reason: "signedOut" });
  }
  const body = yield* HttpClientResponse.filterStatusOk(response).pipe(
    Effect.flatMap(HttpClientResponse.schemaBodyJson(ClaimResponse)),
    Effect.timeout("25 seconds"),
    Effect.mapError((cause) => new ClaudeResetCreditError({ reason: "requestFailed", cause })),
  );
  if (body.result === "cooldown") {
    return yield* new ClaudeResetCreditError({ reason: "coolingDown" });
  }
  // Claude could not say whether the claim landed, so, like the CLI, keep the
  // request id and let the retry ask about the same claim.
  if (body.result === "unavailable") {
    return yield* new ClaudeResetCreditError({ reason: "unconfirmed" });
  }
  return CLAIM_OUTCOMES[body.result];
});
