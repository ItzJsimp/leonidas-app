import type { TaskBoardTask } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import type * as ProcessRunner from "../processRunner.ts";

/** The activity-note prefix of a card closed by proof. The Daily review digest looks for it. */
export const PROOF_CLOSE_MARK = "Closed by proof.";

/**
 * Proof closes a card with no human look: every Done when gate ticked, the agent reported Verify
 * as passed, and the code is on main. `reviewerPass` is `undefined` with no Reviewer on duty, and
 * `false` when one is on duty and has not passed it. A card with no gates never has proof.
 */
export const proofComplete = (
  task: Pick<TaskBoardTask, "checklist" | "verified">,
  landed: boolean,
  reviewerPass?: boolean,
): boolean =>
  task.checklist !== undefined &&
  task.checklist.total > 0 &&
  task.checklist.done === task.checklist.total &&
  task.verified === true &&
  landed &&
  reviewerPass !== false;

/**
 * True when no commit made in `cwd` during the run is missing from `origin/main`. A run with no
 * commits counts as landed. Any Git failure (no remote, no repo) is not proof, so it is false.
 * shortcut: reads the local `origin/main` ref without a fetch, so a landing that another machine
 * made shows up only after the next fetch. Upgrade when cards close across machines.
 */
export const gitRunLanded = (
  runner: ProcessRunner.ProcessRunner["Service"],
  cwd: string,
  since: string,
  until: string | null,
): Effect.Effect<boolean> =>
  runner
    .run({
      command: "git",
      args: [
        "log",
        `--since=${since}`,
        ...(until === null ? [] : [`--until=${until}`]),
        "--pretty=format:%h",
        "HEAD",
        "--not",
        "origin/main",
      ],
      cwd,
      timeout: "5 seconds",
      maxOutputBytes: 64 * 1024,
    })
    .pipe(
      Effect.map((out) => out.code === 0 && out.stdout.trim() === ""),
      Effect.orElseSucceed(() => false),
    );
