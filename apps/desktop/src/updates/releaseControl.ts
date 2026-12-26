// @effect-diagnostics nodeBuiltinImport:off - one short `gh` call per action, run at the Node adapter boundary.
import * as NodeChildProcess from "node:child_process";
import type { ReleaseControlAction, ReleaseControlResult } from "@t3tools/contracts";

export type Gh = (args: ReadonlyArray<string>) => Promise<string>;

const REPO = "ItzJsimp/leonidas-app";

const runGh: Gh = (args) =>
  new Promise((resolve, reject) => {
    NodeChildProcess.execFile(
      "gh",
      [...args],
      { timeout: 20_000, windowsHide: true },
      (error, stdout, stderr) =>
        error ? reject(new Error(stderr.trim() || error.message)) : resolve(stdout),
    );
  });

/** Same effects as apps/server releaseControl.ts: the pause flag release-batch.yml reads, and a release now. */
export async function runReleaseControl(
  action: ReleaseControlAction,
  gh: Gh = runGh,
): Promise<ReleaseControlResult> {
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

  const paused = await gh(["variable", "get", "RELEASE_PAUSED", "-R", REPO]).then(
    (out) => out.trim() === "true",
    () => false, // The variable does not exist until the first pause.
  );
  const waiting = await (async () => {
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
  })();
  const message = {
    status: "Release batch status.",
    pause: "Paused: no release starts until resume.",
    resume: "Resumed: the next release goes out at 8 AM or 8 PM Arizona time.",
    ship_now: "Started a team release now. It skips the schedule and the pause.",
  }[action];
  return { paused, waiting, message };
}
