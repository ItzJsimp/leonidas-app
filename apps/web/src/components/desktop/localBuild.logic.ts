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
