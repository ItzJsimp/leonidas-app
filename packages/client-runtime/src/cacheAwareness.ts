/** Provider evidence only. Missing fields never imply a cache miss or a lifetime. */
export interface CacheObservation {
  readonly inputTokens?: number | null | undefined;
  readonly cachedInputTokens?: number | null | undefined;
  readonly reportedAt: number;
  readonly ttlMs?: number | undefined;
  /** Time of the latest model call. Each call refreshes the cache. */
  readonly anchorAt?: number | undefined;
}
export type CacheWarningCategory =
  | "model"
  | "account"
  | "configuration"
  | "context"
  | "expiry"
  | "reuse-drop";
export interface CacheImpact {
  readonly category: CacheWarningCategory;
  readonly confirmed: boolean;
  readonly message: string;
}
const valid = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

export function cacheStatus(observation: CacheObservation | null, now: number) {
  const read = observation?.cachedInputTokens;
  const input = observation?.inputTokens;
  const readRate = valid(read) && valid(input) && input > 0 && read <= input ? read / input : null;
  const remainingMs =
    observation &&
    valid(observation.ttlMs) &&
    observation.ttlMs > 0 &&
    valid(observation.anchorAt) &&
    valid(now) &&
    observation.anchorAt <= now &&
    observation.anchorAt <= observation.reportedAt
      ? Math.max(0, observation.anchorAt + observation.ttlMs - now)
      : null;
  const state = !valid(read)
    ? "unknown"
    : read === 0
      ? "no-reuse"
      : remainingMs === null
        ? "reported"
        : remainingMs === 0
          ? "possibly-expired"
          : "estimated";
  return { state, remainingMs, readRate } as const;
}

// Which models keep their prompt cache through an effort change. Update this list when one ships.
// Claude: code.claude.com/docs/en/prompt-caching#changing-effort-level
// Codex: `supports_reasoning_effort_updates` in openai/codex `models-manager/models.json`
// shortcut: assumes each provider's own endpoint and a current CLI. A gateway, a custom base URL or
// CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS can still lose the cache; read the instance setup if needed.
const CLAUDE_FIRST_KEEPING_VERSION: Record<string, number> = {
  fable: 5.1,
  mythos: 5.1,
  opus: 5.5,
  sonnet: 5.5,
  haiku: 5.5,
};
const CODEX_KEEPING_MODELS = new Set([
  "gpt-6-astra",
  "gpt-6.1-sol",
  "gpt-6.1-terra",
  "gpt-6.2-astra",
  "gpt-6.2-sol",
  "gpt-6.3-astra",
]);

/** "keeps" or "loses" only where a provider says so. */
function effortChangeCache(driver: string | undefined, model: string) {
  if (driver === "codex") return CODEX_KEEPING_MODELS.has(model) ? "keeps" : "unknown";
  if (driver !== "claudeAgent") return "unknown";
  const [, family, major, minor = "0"] =
    /^claude-([a-z]+)-(\d+)(?:-(\d{1,2})(?!\d))?/.exec(model) ?? [];
  const first = CLAUDE_FIRST_KEEPING_VERSION[family ?? ""];
  if (first === undefined) return "unknown";
  return Number(`${major}.${minor}`) >= first ? "keeps" : "loses";
}

const optionValues = (options: unknown): Record<string, unknown> =>
  Array.isArray(options)
    ? Object.fromEntries(options.map((option) => [option.id, option.value]))
    : { ...(options as Record<string, unknown> | undefined) };

const EFFORT_OPTION_IDS = new Set(["effort", "reasoningEffort"]);
// These also change the Claude Code setup around the request, so nothing is documented for them.
const SPECIAL_EFFORTS = new Set<unknown>(["ultracode", "ultrathink"]);

export function cacheActionImpact(
  from:
    | { readonly instanceId: string; readonly model: string; readonly options?: unknown }
    | null
    | undefined,
  to: { readonly instanceId: string; readonly model: string; readonly options?: unknown },
  hasReusableContext: boolean,
  /** Provider driver of `to`. Without it an effort change counts as unknown. */
  driver?: string,
): CacheImpact | null {
  if (!from || !hasReusableContext) return null;
  if (from.instanceId !== to.instanceId)
    return {
      category: "account",
      confirmed: false,
      message: "A new connection starts a new cache. The next message may cost more.",
    };
  if (from.model !== to.model)
    return {
      category: "model",
      confirmed: true,
      message: "A new model cannot use this cache. The next message may cost more.",
    };
  const before = optionValues(from.options);
  const after = optionValues(to.options);
  const changed = Object.keys({ ...before, ...after }).filter((id) => before[id] !== after[id]);
  if (changed.length === 0) return null;
  const configuration = (message: string): CacheImpact => ({
    category: "configuration",
    confirmed: false,
    message,
  });
  if (!changed.every((id) => EFFORT_OPTION_IDS.has(id)))
    return configuration("Changed options can reduce cache reuse. The next message may cost more.");
  const special = changed.some(
    (id) => SPECIAL_EFFORTS.has(before[id]) || SPECIAL_EFFORTS.has(after[id]),
  );
  // Claude cannot change effort inside a chat's cache while thinking is off.
  const effect =
    special || after.thinking === false ? "unknown" : effortChangeCache(driver, to.model);
  if (effect === "keeps") return null;
  return configuration(
    effect === "loses"
      ? "A new effort level starts a new cache on this model. The next message may cost more."
      : "A new effort level may start a new cache. The next message may cost more.",
  );
}

export interface CacheNoticeRecord {
  readonly key: string;
  readonly observation: CacheObservation;
  readonly lastViewedAt: number;
  readonly notifiedCycle: number | null;
}
export function collectExpiryNotices(
  records: readonly CacheNoticeRecord[],
  now: number,
  snoozedUntil: number,
) {
  if (!valid(now) || snoozedUntil > now) return [];
  return records.filter((record) => {
    const status = cacheStatus(record.observation, now);
    const ttl = record.observation.ttlMs;
    return (
      now >= record.lastViewedAt &&
      now - record.lastViewedAt <= 60 * 60_000 &&
      record.notifiedCycle !== record.observation.anchorAt &&
      status.state === "estimated" &&
      status.remainingMs !== null &&
      status.remainingMs <= Math.min(10 * 60_000, (ttl ?? 0) * 0.2)
    );
  });
}
