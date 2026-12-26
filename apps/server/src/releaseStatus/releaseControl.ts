import type { ReleaseControlResult } from "@t3tools/contracts";

import { type Gh, REPO, runGh } from "./releaseStatus.ts";

export type ReleaseControlAction = "status" | "pause" | "resume" | "ship_now";

/**
 * Steers the release batch through `gh`: the pause flag release-batch.yml reads, and a release now.
 * Same effects as scripts/Set-ReleaseControl.ps1.
 */
export function makeReleaseControl(gh: Gh = runGh) {
  const readPaused = async () => {
    try {
      return (await gh(["variable", "get", "RELEASE_PAUSED", "-R", REPO])).trim() === "true";
    } catch {
      return false; // The variable does not exist until the first pause.
    }
  };
  const readWaiting = async (): Promise<number | null> => {
    try {
      const [last] = JSON.parse(
        await gh([
          "release",
          "list",
          "-R",
          REPO,
          "--exclude-drafts",
          "--limit",
          "1",
          "--json",
          "tagName",
        ]),
      ) as { tagName: string }[];
      if (!last) return null;
      return Number(
        (
          await gh(["api", `repos/${REPO}/compare/${last.tagName}...main`, "--jq", ".ahead_by"])
        ).trim(),
      );
    } catch {
      return null;
    }
  };

  return async (action: ReleaseControlAction): Promise<ReleaseControlResult> => {
    if (action === "pause" || action === "resume") {
      await gh([
        "variable",
        "set",
        "RELEASE_PAUSED",
        "--body",
        String(action === "pause"),
        "-R",
        REPO,
      ]);
    }
    if (action === "ship_now") await gh(["workflow", "run", "team-release.yml", "-R", REPO]);
    const message = {
      status: "Release batch status.",
      pause: "Paused: no release starts until resume.",
      resume: "Resumed: the next release goes out at 8 AM or 8 PM Arizona time.",
      ship_now: "Started a team release now. It skips the schedule and the pause.",
    }[action];
    return { paused: await readPaused(), waiting: await readWaiting(), message };
  };
}

// Built per call so a test that mocks releaseStatus.ts does not break on import.
export const runReleaseControl = (action: ReleaseControlAction) => makeReleaseControl()(action);
