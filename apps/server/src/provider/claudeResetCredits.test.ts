import * as NodeServices from "@effect/platform-node/NodeServices";
import { it as effectIt } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Fiber from "effect/Fiber";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as TestClock from "effect/testing/TestClock";
import { HttpClient, HttpClientResponse, UrlParams } from "effect/http";
import { describe, expect, it } from "vite-plus/test";

import { withUsageReadTime } from "./ClaudeProvider.ts";
import * as ClaudeResetCredits from "./claudeResetCredits.ts";

const NOW = Date.parse("2026-09-22T12:00:00.000Z");
const grant = (overrides: Record<string, unknown>) => ({
  id: "grant_a",
  resets_left: 1,
  usable_now: true,
  ...overrides,
});

const writeLogin = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = yield* fs.makeTempDirectoryScoped();
  yield* fs.writeFileString(
    path.join(directory, ".credentials.json"),
    '{"claudeAiOauth":{"accessToken":"oauth-token"}}',
  );
  const accountConfigPath = path.join(directory, ".claude.json");
  yield* fs.writeFileString(accountConfigPath, '{"oauthAccount":{"organizationUuid":"org-1"}}');
  return { configDir: directory, accountConfigPath };
});

const respond = (status: number, body: unknown) =>
  HttpClient.make((request) =>
    Effect.succeed(HttpClientResponse.fromWeb(request, Response.json(body, { status }))),
  );
const refuseRequests = HttpClient.make(() => Effect.die("must not send a request"));

describe("claudeResetCreditsToContract", () => {
  it("counts live grants and pins the next usable one", () => {
    expect(
      ClaudeResetCredits.claudeResetCreditsToContract(
        {
          eligible: true,
          next_grant_id: "grant_a",
          grants: [
            grant({ resets_left: 2, ends_at: "2026-10-01T00:00:00Z" }),
            grant({ id: "paused", paused: true }),
            grant({ id: "expired", ends_at: "2026-09-01T00:00:00Z" }),
            grant({ id: "garbled", ends_at: "not a date" }),
            grant({ id: "date_only", ends_at: "2026-10-01" }),
            grant({ id: "impossible", ends_at: "2027-02-30T00:00:00Z" }),
            grant({ id: "empty", ends_at: "" }),
            grant({ id: "Not Valid" }),
            grant({ id: "grant_b", resets_left: 3, usable_now: false }),
          ],
        },
        NOW,
      ),
    ).toEqual({
      availableCount: 2,
      nextCreditId: "grant_a",
      nextExpiresAt: "2026-10-01T00:00:00.000Z",
    });
  });

  it("offers nothing to redeem without a usable next grant or an eligible account", () => {
    expect(
      ClaudeResetCredits.claudeResetCreditsToContract(
        { eligible: true, next_grant_id: "grant_a", grants: [grant({ usable_now: false })] },
        NOW,
      ),
    ).toEqual({ availableCount: 0 });
    expect(
      ClaudeResetCredits.claudeResetCreditsToContract({ eligible: true, grants: [grant({})] }, NOW),
    ).toEqual({
      availableCount: 0,
    });
    expect(
      ClaudeResetCredits.claudeResetCreditsToContract(
        { eligible: false, grants: [grant({})] },
        NOW,
      ),
    ).toBeUndefined();
    expect(ClaudeResetCredits.claudeResetCreditsToContract(undefined, NOW)).toBeUndefined();
  });
});

effectIt.layer(NodeServices.layer)("readClaudeResetCredits", (it) => {
  it.effect("reads the grants with the CLI's request", () =>
    Effect.gen(function* () {
      const { configDir } = yield* writeLogin;
      const client = HttpClient.make((request) => {
        expect(request.method).toBe("GET");
        expect(request.url).toBe("https://api.anthropic.com/api/oauth/usage");
        expect(UrlParams.toString(request.urlParams)).toBe("cedar_ember=1&skip_spend=1");
        expect(request.headers.authorization).toBe("Bearer oauth-token");
        expect(request.headers["anthropic-beta"]).toBe("oauth-2025-04-20");
        expect(request.headers["user-agent"]).toBe("claude-cli/2.1.0 (external, cli)");
        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            Response.json({
              cedar_ember: { eligible: true, next_grant_id: "grant_a", grants: [grant({})] },
            }),
          ),
        );
      });
      const credits = yield* ClaudeResetCredits.readClaudeResetCredits(configDir, "2.1.0").pipe(
        Effect.provideService(HostProcess.Platform, "linux"),
        Effect.provideService(HttpClient.HttpClient, client),
      );
      expect(credits).toEqual({ availableCount: 1, nextCreditId: "grant_a" });
    }),
  );

  it.effect("reads nothing from keychain logins or failed requests", () =>
    Effect.gen(function* () {
      const { configDir } = yield* writeLogin;
      const darwin = yield* ClaudeResetCredits.readClaudeResetCredits(configDir, "2.1.0").pipe(
        Effect.provideService(HostProcess.Platform, "darwin"),
        Effect.provideService(HttpClient.HttpClient, refuseRequests),
      );
      const limited = yield* ClaudeResetCredits.readClaudeResetCredits(configDir, "2.1.0").pipe(
        Effect.provideService(HostProcess.Platform, "linux"),
        Effect.provideService(HttpClient.HttpClient, respond(429, {})),
      );
      expect([darwin, limited]).toEqual([undefined, undefined]);
    }),
  );

  it.effect("leaves the usage endpoint alone after a 429", () =>
    Effect.gen(function* () {
      const { configDir } = yield* writeLogin;
      let calls = 0;
      const limited = HttpClient.make((request) => {
        calls += 1;
        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response("{}", { status: 429, headers: { "retry-after": "120" } }),
          ),
        );
      });
      const run = <A, E, R>(read: Effect.Effect<A, E, R>) =>
        read.pipe(
          Effect.provideService(HostProcess.Platform, "linux"),
          Effect.provideService(HttpClient.HttpClient, limited),
        );
      yield* run(ClaudeResetCredits.readClaudeResetCredits(configDir, "2.1.0"));
      yield* run(ClaudeResetCredits.readClaudeResetCredits(configDir, "2.1.0"));
      // Both reads ask the same endpoint, so one 429 holds both.
      yield* run(ClaudeResetCredits.readClaudeOauthUsage(configDir, "2.1.0"));
      expect(calls).toBe(1);
      yield* TestClock.adjust("121 seconds");
      yield* run(ClaudeResetCredits.readClaudeResetCredits(configDir, "2.1.0"));
      expect(calls).toBe(2);
    }),
  );
});

const ClaimBody = Schema.fromJsonString(
  Schema.Struct({ program: Schema.String, grant_id: Schema.String, request_id: Schema.String }),
);
const decodeClaimBody = Schema.decodeEffect(ClaimBody);

const consume = (client: HttpClient.HttpClient, ids = { grantId: "grant_a", requestId: "r-1" }) =>
  Effect.gen(function* () {
    const login = yield* writeLogin;
    return yield* ClaudeResetCredits.consumeClaudeResetCredit({
      ...login,
      version: "2.1.0",
      ...ids,
    }).pipe(
      Effect.provideService(HostProcess.Platform, "linux"),
      Effect.provideService(HttpClient.HttpClient, client),
      Effect.result,
    );
  });

effectIt.layer(NodeServices.layer)("consumeClaudeResetCredit", (it) => {
  it.effect("claims the grant for the organization", () =>
    Effect.gen(function* () {
      const client = HttpClient.make((request) =>
        Effect.gen(function* () {
          expect(request.method).toBe("POST");
          expect(request.url).toBe(
            "https://api.anthropic.com/api/organizations/org-1/reset_rate_limits",
          );
          expect(request.headers.authorization).toBe("Bearer oauth-token");
          const body =
            request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "";
          expect(yield* decodeClaimBody(body)).toEqual({
            program: "cedar_ember",
            grant_id: "grant_a",
            request_id: "r-1",
          });
          return HttpClientResponse.fromWeb(request, Response.json({ result: "reset" }));
        }).pipe(Effect.orDie),
      );
      expect(yield* consume(client)).toMatchObject({ _tag: "Success", success: "reset" });
    }),
  );

  it.effect("maps each answer to an outcome or a failure", () =>
    Effect.gen(function* () {
      for (const [result, outcome] of [
        ["not_limited", "nothingToReset"],
        ["already_used", "alreadyRedeemed"],
        ["ineligible", "noCredit"],
      ] as const) {
        expect(yield* consume(respond(200, { result }))).toMatchObject({ success: outcome });
      }
      for (const client of [
        respond(200, { result: "cooldown" }),
        respond(429, {}),
        respond(401, {}),
      ]) {
        const result = yield* consume(client);
        expect(result).toMatchObject({ _tag: "Failure" });
        if (result._tag === "Failure") {
          expect(ClaudeResetCredits.isSettledClaudeResetCreditFailure(result.failure)).toBe(true);
        }
      }
      for (const client of [respond(500, {}), respond(200, { result: "unavailable" })]) {
        const unanswered = yield* consume(client);
        expect(unanswered).toMatchObject({ _tag: "Failure" });
        if (unanswered._tag === "Failure") {
          expect(ClaudeResetCredits.isSettledClaudeResetCreditFailure(unanswered.failure)).toBe(
            false,
          );
        }
      }
    }),
  );

  it.effect("times out a stalled claim body", () =>
    Effect.gen(function* () {
      const login = yield* writeLogin;
      const readingBody = yield* Deferred.make<void>();
      const client = HttpClient.make((request) => {
        const response = HttpClientResponse.fromWeb(request, Response.json({ result: "reset" }));
        Object.defineProperty(response, "json", {
          value: Deferred.succeed(readingBody, undefined).pipe(Effect.andThen(Effect.never)),
        });
        return Effect.succeed(response);
      });
      const claim = yield* ClaudeResetCredits.consumeClaudeResetCredit({
        ...login,
        version: "2.1.0",
        grantId: "grant_a",
        requestId: "r-1",
      }).pipe(
        Effect.provideService(HostProcess.Platform, "linux"),
        Effect.provideService(HttpClient.HttpClient, client),
        Effect.result,
        Effect.forkChild,
      );
      yield* Deferred.await(readingBody);
      yield* TestClock.adjust("26 seconds");
      expect(yield* Fiber.join(claim)).toMatchObject({
        _tag: "Failure",
        failure: {
          _tag: "ClaudeResetCreditError",
          reason: "requestFailed",
          cause: { _tag: "TimeoutError" },
        },
      });
    }).pipe(Effect.provide(TestClock.layer())),
  );

  it.effect("refuses malformed ids without sending anything", () =>
    Effect.gen(function* () {
      for (const ids of [
        { grantId: "Bad Grant", requestId: "r-1" },
        { grantId: "grant_a", requestId: "has space" },
      ]) {
        expect(yield* consume(refuseRequests, ids)).toMatchObject({ _tag: "Failure" });
      }
    }),
  );
});

effectIt.layer(NodeServices.layer)("readClaudeOauthUsage", (it) => {
  it.effect("returns the subscription windows the usage endpoint reports", () =>
    Effect.gen(function* () {
      const { configDir } = yield* writeLogin;
      const windows = {
        five_hour: { utilization: 58, resets_at: "2026-09-22T14:29:00Z" },
        seven_day: { utilization: 12, resets_at: "2026-09-28T15:00:00Z" },
      };
      const usage = yield* ClaudeResetCredits.readClaudeOauthUsage(configDir, "2.1.0").pipe(
        Effect.provideService(HostProcess.Platform, "linux"),
        Effect.provideService(HttpClient.HttpClient, respond(200, windows)),
      );
      expect(usage).toEqual({ rate_limits_available: true, rate_limits: windows });
    }),
  );

  it.effect("reads nothing when rate limited or on keychain logins", () =>
    Effect.gen(function* () {
      const { configDir } = yield* writeLogin;
      const limited = yield* ClaudeResetCredits.readClaudeOauthUsage(configDir, "2.1.0").pipe(
        Effect.provideService(HostProcess.Platform, "linux"),
        Effect.provideService(HttpClient.HttpClient, respond(429, {})),
      );
      const darwin = yield* ClaudeResetCredits.readClaudeOauthUsage(configDir, "2.1.0").pipe(
        Effect.provideService(HostProcess.Platform, "darwin"),
        Effect.provideService(HttpClient.HttpClient, refuseRequests),
      );
      expect([limited, darwin]).toEqual([undefined, undefined]);
    }),
  );

  it.effect("leaves the endpoint alone until the Retry-After time passes", () =>
    Effect.gen(function* () {
      const { configDir } = yield* writeLogin;
      let calls = 0;
      const limited = HttpClient.make((request) => {
        calls += 1;
        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response("{}", { status: 429, headers: { "retry-after": "120" } }),
          ),
        );
      });
      const read = () =>
        ClaudeResetCredits.readClaudeOauthUsage(configDir, "2.1.0").pipe(
          Effect.provideService(HostProcess.Platform, "linux"),
          Effect.provideService(HttpClient.HttpClient, limited),
        );
      yield* read();
      expect(ClaudeResetCredits.claudeUsageRetryAt(configDir, 0)).toBe("1970-01-01T00:02:00.000Z");
      yield* read();
      expect(calls).toBe(1);
      yield* TestClock.adjust("121 seconds");
      yield* read();
      expect(calls).toBe(2);
    }),
  );

  it.effect("asks the endpoint again after the wait is cleared by a user refresh", () =>
    Effect.gen(function* () {
      const { configDir } = yield* writeLogin;
      let calls = 0;
      const limited = HttpClient.make((request) => {
        calls += 1;
        return Effect.succeed(
          HttpClientResponse.fromWeb(
            request,
            new Response("{}", { status: 429, headers: { "retry-after": "900" } }),
          ),
        );
      });
      const read = () =>
        ClaudeResetCredits.readClaudeOauthUsage(configDir, "2.1.0").pipe(
          Effect.provideService(HostProcess.Platform, "linux"),
          Effect.provideService(HttpClient.HttpClient, limited),
        );
      yield* read();
      ClaudeResetCredits.clearClaudeUsageRetry(configDir);
      yield* read();
      expect(calls).toBe(2);
    }),
  );

  it.effect("reads nothing when the answer holds no limit windows", () =>
    Effect.gen(function* () {
      const { configDir } = yield* writeLogin;
      const creditsOnly = yield* ClaudeResetCredits.readClaudeOauthUsage(configDir, "2.1.0").pipe(
        Effect.provideService(HostProcess.Platform, "linux"),
        Effect.provideService(
          HttpClient.HttpClient,
          respond(200, { cedar_ember: { eligible: true, next_grant_id: "grant_a", grants: [] } }),
        ),
      );
      expect(creditsOnly).toBeUndefined();
    }),
  );
});

describe("parseRetryAfterMs", () => {
  it("reads seconds and dates, and keeps every wait between 30 seconds and 30 minutes", () => {
    expect(ClaudeResetCredits.parseRetryAfterMs("120", NOW)).toBe(120_000);
    expect(ClaudeResetCredits.parseRetryAfterMs("1", NOW)).toBe(30_000);
    expect(ClaudeResetCredits.parseRetryAfterMs("999999", NOW)).toBe(30 * 60_000);
    // 90 seconds after NOW, as the HTTP date a server would send.
    expect(ClaudeResetCredits.parseRetryAfterMs("Tue, 22 Sep 2026 12:01:30 GMT", NOW)).toBe(90_000);
    expect(ClaudeResetCredits.parseRetryAfterMs(undefined, NOW)).toBe(5 * 60_000);
    expect(ClaudeResetCredits.parseRetryAfterMs("soon", NOW)).toBe(5 * 60_000);
  });
});

describe("saved CLI usage", () => {
  const probedAt = "2026-12-22T00:46:46.000Z";
  const probe = { slashCommands: [], usageCheckedAt: probedAt } as unknown as Parameters<
    typeof withUsageReadTime
  >[0];

  effectIt.effect("dates a saved reading to when the CLI fetched it", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const { accountConfigPath } = yield* writeLogin;
      const readFetchedAt = ClaudeResetCredits.readClaudeUsageFetchedAt(accountConfigPath);
      expect(yield* readFetchedAt).toBeUndefined();

      const fetchedAt = "2026-12-22T00:41:34.350Z";
      yield* fs.writeFileString(
        accountConfigPath,
        `{"cachedUsageUtilization":{"fetchedAtMs":${Date.parse(fetchedAt)},"utilization":{}}}`,
      );
      expect(withUsageReadTime(probe, yield* readFetchedAt).usageCheckedAt).toBe(fetchedAt);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
  );

  it("keeps the probe time for a live read or when the CLI saved nothing", () => {
    expect(withUsageReadTime(probe, Date.parse(probedAt) + 200)).toBe(probe);
    expect(withUsageReadTime(probe, undefined)).toBe(probe);
  });
});
