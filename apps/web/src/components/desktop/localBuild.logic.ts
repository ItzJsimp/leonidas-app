import type { DesktopLocalBuild, DesktopUpdateState } from "@t3tools/contracts";

import { AUTO_INSTALL_IDLE_MS } from "../desktopUpdate.logic";

/** A reload or restart never lands in the middle of a typed word. */
const TYPING_PAUSE_MS = 3_000;
/** How long agents get to reach a safe point before the owner decides. */
export const SAFE_POINT_LIMIT_MS = 5 * 60 * 1_000;

type LocalChange = DesktopLocalBuild["changes"][number];

/**
 * The staged local build waiting to apply. A downloaded team release goes first. This reads
 * downloadedVersion and not the status, because each routine check hides the "downloaded" status for a second.
 */
export const readyLocalBuild = (state: DesktopUpdateState | null): DesktopLocalBuild | null =>
  state?.localUpdateSha !== undefined && state.downloadedVersion === null
    ? (state.localBuild ?? null)
    : null;

/** True when the ready build brings a change the owner approved, not only landings from main. */
export const bringsApprovedChange = (build: DesktopLocalBuild) => {
  const ids = new Set(build.changes.map((change) => `${change.id}:${change.sha}`));
  return build.notes.some((note) => note.isNew && ids.has(note.id));
};

type LocalApplyStep = "reload" | "restart" | "pause-agents";

/**
 * What to do now with a ready local build. Interface changes reload at once. An approved change
 * restarts at once, after running agents reach a safe point. Other restarts wait for an idle moment.
 */
export function resolveLocalApply(input: {
  readonly build: DesktopLocalBuild | null;
  readonly enabled: boolean;
  readonly runningCount: number;
  readonly idleMs: number;
}): LocalApplyStep | null {
  const { build, runningCount, idleMs } = input;
  if (build === null || !input.enabled || idleMs < TYPING_PAUSE_MS) return null;
  if (build.applies === "reload") return "reload";
  if (bringsApprovedChange(build)) return runningCount > 0 ? "pause-agents" : "restart";
  return runningCount === 0 && idleMs >= AUTO_INSTALL_IDLE_MS ? "restart" : null;
}

/** New notes first, so the short list shows what this build adds. */
export const orderedLocalNotes = (build: DesktopLocalBuild) => {
  const seen = new Set<string>();
  return [...build.notes]
    .sort((left, right) => Number(right.isNew) - Number(left.isNew))
    .filter(({ note }) => !seen.has(note) && Boolean(seen.add(note)));
};

export function localChangeStatus(change: LocalChange): {
  readonly label: string;
  readonly problem: boolean;
} {
  switch (change.status) {
    case "conflict":
      return { label: "Not in this build", problem: true };
    case "not_landed":
      return { label: "Not landed", problem: true };
    case "landing":
      return { label: "Landing", problem: false };
    case "approved":
      return { label: change.live ? "Live" : "In the next build", problem: false };
  }
}

const LAND_AFTER_MS = 2 * 60 * 60 * 1_000;

/** "Lands on main at 4:15 PM", or null when it does not wait for a time. */
export function localChangeLanding(change: LocalChange, nowMs: number): string | null {
  const approved = Date.parse(change.approvedAt);
  if (change.status !== "approved" || !Number.isFinite(approved)) return null;
  const at = approved + LAND_AFTER_MS;
  if (at <= nowMs) return "Lands on main soon";
  const time = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(at);
  return `Lands on main at ${time}`;
}

/** The message that sends a stuck change back to its agent. One per change, commit and problem. */
export function localChangeRepair(
  change: LocalChange,
): { readonly key: string; readonly text: string } | null {
  if (change.threadId === "" || (change.status !== "not_landed" && change.status !== "conflict")) {
    return null;
  }
  const what =
    change.status === "conflict"
      ? "conflicts with newer work, so the local build runs without it"
      : "did not land on main. It still runs in the local build";
  return {
    key: `${change.id}:${change.sha}:${change.status}`,
    text: [
      `Your approved change \`${change.id}\` ${what}.`,
      `Reason: ${change.error || "none given"}`,
      `Fix the cause on its branch and commit. Then run \`pwsh -NoProfile -File scripts/Set-LocalChange.ps1 -Action Update -Id ${change.id}\`. Ask me again only if the fix changes what I approved.`,
    ].join("\n\n"),
  };
}

/** What the person already heard about, and the notes of the builds since they last closed the bar. */
export interface AppliedNotes {
  /** Null until the first local build was read, so an old build is not announced as new. */
  readonly seenIds: ReadonlyArray<string> | null;
  readonly seenNotes: ReadonlyArray<string>;
  readonly unread: ReadonlyArray<string>;
}

const SEEN_LIMIT = 400;
const changeIdOf = (id: string) => (id.includes(":") ? id.slice(0, id.indexOf(":")) : null);

/**
 * Adds the notes that started to run since the last look to `unread`. A change that lands on main
 * keeps its words but gets a new id, so known words are not new. A new version of a known change is.
 */
export function noteAppliedChanges(known: AppliedNotes, build: DesktopLocalBuild): AppliedNotes {
  const running = build.notes.filter((entry) => !entry.isNew);
  const ids = new Set(known.seenIds);
  const texts = new Set(known.seenNotes);
  if (known.seenIds !== null && running.every((entry) => ids.has(entry.id))) return known;
  const changeIds = new Set([...ids].map(changeIdOf));
  const fresh =
    known.seenIds === null
      ? []
      : running.filter(({ id, note }) => {
          const changeId = changeIdOf(id);
          const newVersion = changeId !== null && changeIds.has(changeId);
          return !ids.has(id) && (newVersion || !texts.has(note));
        });
  const add = (old: Iterable<string>, more: ReadonlyArray<string>) => [
    ...new Set([...old, ...more]),
  ];
  return {
    seenIds: add(
      ids,
      running.map((entry) => entry.id),
    ).slice(-SEEN_LIMIT),
    seenNotes: add(
      texts,
      running.map((entry) => entry.note),
    ).slice(-SEEN_LIMIT),
    unread: add(
      fresh.map((entry) => entry.note),
      known.unread,
    ),
  };
}
