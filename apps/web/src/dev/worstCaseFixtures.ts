// Dev-only worst-case fixtures for the break-ui pass. Each builder takes the real snapshot data and
// returns data of the same shape, so the fixture enters the UI where real data does.
import type {
  ChatQuotaReport,
  EnvironmentId,
  ProviderInstanceId,
  ServerProvider,
  ServerProviderUsageWindow,
  ThreadId,
} from "@t3tools/contracts";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";

export const WORST_CASE_MODES = ["demo", "worst", "empty", "one", "huge"] as const;
export type WorstCaseMode = (typeof WORST_CASE_MODES)[number];

const NOW = Date.now();
const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();
const DAY = 86_400_000;

// No limit on the thread entity (orchestrationV2.ts:401). The agent rename tool caps titles at
// 512 (threadMetadataMcp.ts:30), so this is the longest title an agent can write.
const PASTED_ERROR =
  "Fix TypeError: Cannot read properties of undefined (reading 'environmentId') at renderThreadRowInner (Sidebar.tsx:3684:47) at Array.map (<anonymous>) at SidebarProjectGroup (Sidebar.tsx:3865:29) when the sidebar opens with a workspace that has no projects and the snapshot database was copied from another machine, then the composer stays disabled and the Usage tab shows Reading quota forever until the app restarts, also the same thing happens on the laptop after the update to 0.9.14 and on the phone when it reconnects over T3 Connect";
const TITLE_MAX = PASTED_ERROR.padEnd(512, " and again").slice(0, 512);

const WORST_TITLES: ReadonlyArray<string> = [
  TITLE_MAX,
  "Investigate https://example.com/workspaces/acme/projects/q3-launch/docs/9f8e7d6c5b4a?tab=comments&filter=unresolved",
  "J",
  "Benachrichtigungseinstellungenüberarbeitung",
  "Đặng Thị Ngọc Hân: sửa lỗi đăng nhập",
  "نور الهدى: إصلاح الشريط الجانبي",
  "👩🏽‍💻 Priya's onboarding flow",
  "<script>alert(1)</script> &amp; **bold**",
  "Line one\nLine two",
  "王秀英的发布清单整理和季度回顾",
  "Q3 Board Deck: FINAL (revised) v12 [approved by legal].pdf",
  "Review bartholomew.fitzgerald@northwind-industries-holdings.example.com access",
];

const HUGE_TITLES = [
  "Fix flaky sidebar test",
  "Add usage export to CSV",
  "Refactor quota audit query",
  "Update onboarding copy",
  "Investigate slow startup on laptop",
];

function threadsFrom(
  base: ReadonlyArray<EnvironmentThreadShell>,
  titles: ReadonlyArray<string>,
): ReadonlyArray<EnvironmentThreadShell> {
  // The newest thread is almost surely in the active workspace, so the sidebar keeps the copies.
  const template = base.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  if (!template) return base;
  return titles.map((title, index) => {
    // Spread the other failures across rows: timestamps, branches, sections, attention flags.
    const age = [0, 12 * DAY, 3 * 365 * DAY, -3 * DAY, 60_000][index % 5]!;
    return {
      ...template,
      id: `worst-case-thread-${index}` as ThreadId,
      title,
      branch:
        index % 3 === 0
          ? "task/aleksandra/fix-sidebar-row-overflow-when-email-is-very-long-v2"
          : null,
      worktreePath: null,
      latestUserMessageAt: iso(-age),
      lastActivityAt: iso(-age),
      createdAt: iso(-age - DAY),
      updatedAt: iso(-age),
      hasPendingApprovals: index === 1,
      hasPendingUserInput: index === 2,
      pinnedAt: index === 4 ? iso(-DAY) : null,
      settledOverride: index >= 9 && index < 12 ? "settled" : null,
      settledAt: index >= 9 && index < 12 ? iso(-DAY) : null,
      snoozedUntil: index === 8 ? iso(30 * DAY) : null,
      snoozedAt: index === 8 ? iso(-DAY) : null,
      pullRequests: [],
      pendingBackgroundTasks: [],
      archivedAt: null,
      // A few rows run, so the Agents card lists them too.
      runtime: [0, 3, 5, 6, 7].includes(index)
        ? {
            status: "running" as const,
            activeRunId: null,
            activityStartedAt: iso(-60_000),
            providerInstanceId: template.providerInstanceId,
            providerName: null,
            lastError: null,
            updatedAt: iso(0),
          }
        : template.runtime,
    };
  });
}

export function worstThreads(
  mode: WorstCaseMode,
  base: ReadonlyArray<EnvironmentThreadShell>,
): ReadonlyArray<EnvironmentThreadShell> {
  switch (mode) {
    case "demo":
      return base;
    case "empty":
      return [];
    case "one":
      return threadsFrom(base, ["Fix login"]);
    case "huge":
      return threadsFrom(
        base,
        Array.from({ length: 1000 }, (_, i) => `${HUGE_TITLES[i % HUGE_TITLES.length]} #${i + 1}`),
      );
    case "worst":
      return threadsFrom(base, WORST_TITLES);
  }
}

const windows = (session: number, weekly: number): ServerProviderUsageWindow[] => [
  {
    id: "five_hour",
    kind: "session",
    label: "5-hour",
    usedPercent: session,
    resetsAt: iso(DAY / 6),
  },
  {
    id: "seven_day",
    kind: "weekly",
    label: "Weekly (Opus and Sonnet combined, all surfaces)",
    usedPercent: weekly,
    resetsAt: iso(6 * DAY),
  },
];

// Long names: displayName has no length limit (server.ts:242). Instance ids cap at 64 chars.
const WORST_ACCOUNTS: ReadonlyArray<{
  id: string;
  name: string;
  email: string;
  plan: string;
  windows: ServerProviderUsageWindow[] | null;
}> = [
  {
    id: "claude-northwind-industries-holdings-aleksandra-wisniewska-k",
    name: "Claude · Northwind Industries Holdings (Aleksandra Wiśniewska-Kowalczyk)",
    email: "aleksandra.wisniewska-kowalczyk@northwind-industries-holdings.example.com",
    plan: "Max 20x Enterprise Seat",
    windows: windows(100, 100),
  },
  { id: "j", name: "J", email: "a@b.test", plan: "Pro", windows: windows(0, 0) },
  {
    id: "codex-enterprise-workspace",
    name: "Codex Enterprise Workspace for bartholomew.fitzgerald@northwind-industries-holdings.example.com",
    email: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
    plan: "Enterprise",
    // Missing: the account never reported its limits.
    windows: null,
  },
];

function providersFrom(
  base: ReadonlyArray<ServerProvider>,
  accounts: typeof WORST_ACCOUNTS,
): ReadonlyArray<ServerProvider> {
  const template = base.find((provider) => provider.auth.status === "authenticated") ?? base[0];
  if (!template) return base;
  return accounts.map((account) => {
    const { usageLimits: _drop, ...rest } = template;
    return {
      ...rest,
      instanceId: account.id as ProviderInstanceId,
      displayName: account.name,
      auth: { ...template.auth, email: account.email, label: account.plan },
      ...(account.windows
        ? {
            usageLimits: {
              checkedAt: iso(0),
              windows: account.windows,
              credentialFingerprint: account.id,
            },
          }
        : {}),
    };
  });
}

export function worstProviders(
  mode: WorstCaseMode,
  base: ReadonlyMap<EnvironmentId, ReadonlyArray<ServerProvider>>,
): ReadonlyMap<EnvironmentId, ReadonlyArray<ServerProvider>> {
  if (mode === "demo") return base;
  const next = new Map<EnvironmentId, ReadonlyArray<ServerProvider>>();
  for (const [environmentId, providers] of base) {
    next.set(
      environmentId,
      mode === "empty"
        ? []
        : providersFrom(providers, mode === "one" ? WORST_ACCOUNTS.slice(1, 2) : WORST_ACCOUNTS),
    );
  }
  return next;
}

const chat = (
  threadIndex: number | string,
  account: string,
  fiveHour: number,
  weekly: number,
  sharedPoints: number,
  lastAgoMs: number,
) => ({
  threadId: typeof threadIndex === "number" ? `worst-case-thread-${threadIndex}` : threadIndex,
  providerInstanceId: account as ProviderInstanceId,
  fiveHour: { points: fiveHour, sharedPoints },
  weekly: { points: weekly, sharedPoints },
  firstAt: iso(-lastAgoMs - DAY),
  lastAt: iso(-lastAgoMs),
});

export function worstQuotaReport(mode: WorstCaseMode): ChatQuotaReport {
  const [big, tiny, missing] = WORST_ACCOUNTS.map((account) => account.id);
  switch (mode) {
    case "demo":
    case "empty":
      return { coverageStart: null, chats: [] };
    case "one":
      return { coverageStart: iso(-DAY), chats: [chat(0, tiny!, 1, 1, 0, 60_000)] };
    case "huge":
      return {
        coverageStart: iso(-30 * DAY),
        chats: Array.from({ length: 1000 }, (_, i) =>
          chat(i, big!, (i * 7) % 100, (i * 13) % 100, i % 4 === 0 ? 1 : 0, i * 3_600_000),
        ),
      };
    case "worst":
      return {
        coverageStart: iso(-30 * DAY),
        chats: [
          chat(0, big!, 100, 100, 0, 0),
          // Weekly points add up across four weeks in the 30-day range.
          chat(1, big!, 100, 142, 12, 12 * DAY),
          chat(2, tiny!, 0.4, 0.4, 0, 3 * 365 * DAY),
          chat(3, missing!, 0, 0, 0, DAY),
          chat(
            "thread-the-app-no-longer-knows",
            "removed-account-northwind-holdings-2025",
            37,
            64,
            0,
            DAY,
          ),
          chat(7, big!, 12, 23, 5, -3 * DAY),
          chat(9, tiny!, 55, 8, 0, 60_000),
        ],
      };
  }
}
