// @effect-diagnostics nodeBuiltinImport:off globalConsole:off - Git hooks run before dependency installation, with Node built-ins only.
// commit-msg guard. Runs the same Release-Note check as the merge queue, at commit time,
// so a bad note fails in seconds and not after a full queue run. It also asks for a phone web
// check (.agents/rules/phone-web.md) and a Doop canvas update (.agents/rules/doop-canvas.md) on UI commits.
// A commit with `Release-Note: none` passes here: the queue judges the whole range.
// Fails open: an unreadable message file exits 0 with no output.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeURL from "node:url";
import { checkReleaseNotes, isUserVisible } from "./check-release-notes.ts";

const SKIPPED_SUBJECT = /^(?:Merge |Revert |fixup! |squash! )/;
const NONE_NOTE = /^Release-Note:\s*none\s*$/im;

/** Plain reasons the message breaks the Release-Note rules; empty when it passes. */
export function messageProblems(message: string, root: string): string[] {
  const clean = message
    .split("\n")
    .filter((line) => !line.startsWith("#"))
    .join("\n")
    .trim();
  const [subject = "", ...rest] = clean.split("\n");
  const body = rest.join("\n");
  if (!subject || SKIPPED_SUBJECT.test(subject)) return [];
  // Same rule as the merge queue: `none` only covers an internal subject.
  if (NONE_NOTE.test(body)) {
    return isUserVisible(subject)
      ? [
          "`Release-Note: none` needs an internal subject scope (ci, dev, docs, scripts, test). Use one, or write a real note",
        ]
      : [];
  }
  return checkReleaseNotes({ commits: [{ subject, body }], kind: "patch", root }).reasons;
}

const PHONE_UI = /^apps\/web\/src\/.+\.(?:tsx|css)$/;
// Tests, dev tools and parts that only the desktop app draws.
const NOT_PHONE_UI =
  /\.(?:test|stories|fixture)\.|\/(?:dev|desktop)\/|\/(?:Desktop|Electron|SnapShot)[^/]*$/;
// `checked` must name the width it was checked at, so a bare "checked" is not proof.
const PHONE_TRAILER =
  /^Phone-Web:[ \t]*(?:checked at \d+ ?px|not needed)\b[^\w\n]*\w+(?:[^\w\n]+\w+){2,}/im;

/** The phone UI files of a commit that has no `Phone-Web:` trailer; empty when it passes. */
export function unprovenPhoneUi(message: string, files: readonly string[]): string[] {
  if (SKIPPED_SUBJECT.test(message.trimStart()) || PHONE_TRAILER.test(message)) return [];
  return files.filter((file) => PHONE_UI.test(file) && !NOT_PHONE_UI.test(file));
}

const DOOP_TRAILER = /^Doop:[ \t]*(?:updated|not needed)\b[^\w\n]*\w+(?:[^\w\n]+\w+){2,}/im;

/** The UI files of a commit that has no `Doop:` trailer; empty when it passes. Same file filter as the phone check. */
export function unprovenDoop(message: string, files: readonly string[]): string[] {
  if (SKIPPED_SUBJECT.test(message.trimStart()) || DOOP_TRAILER.test(message)) return [];
  return files.filter((file) => PHONE_UI.test(file) && !NOT_PHONE_UI.test(file));
}

function stagedFiles(): string[] {
  try {
    const args = ["diff", "--cached", "--name-only", "--diff-filter=ACMR"];
    return NodeChildProcess.execFileSync("git", args, { encoding: "utf8" })
      .split("\n")
      .filter(Boolean);
  } catch {
    return [];
  }
}

function main() {
  const file = process.argv[2];
  if (!file) return;
  let message: string;
  try {
    message = NodeFS.readFileSync(file, "utf8");
  } catch {
    return;
  }
  const staged = stagedFiles();
  const phoneUi = unprovenPhoneUi(message, staged);
  if (phoneUi.length > 0) {
    console.error(
      `Commit blocked: phone web check\n- ${phoneUi.slice(0, 5).join("\n- ")}\n` +
        "Beta users open these screens in a phone browser. Fix: follow .agents/rules/phone-web.md, then add one trailer: `Phone-Web: checked at 390 px, <what you saw>` or `Phone-Web: not needed, <reason>`.",
    );
    process.exitCode = 1;
  }
  const doopUi = unprovenDoop(message, staged);
  if (doopUi.length > 0) {
    console.error(
      `Commit blocked: Doop canvas\n- ${doopUi.slice(0, 5).join("\n- ")}\n` +
        "The Doop canvas must match the shipped screen. Fix: follow .agents/rules/doop-canvas.md, then add one trailer: `Doop: updated <frame id>, <what changed>` or `Doop: not needed, <reason>`.",
    );
    process.exitCode = 1;
  }
  const problems = messageProblems(message, process.cwd());
  if (problems.length === 0) return;
  console.error(
    `Commit blocked: release notes\n${problems.map((r) => `- ${r}`).join("\n")}\n` +
      "Fix: add a plain `Release-Note: <Added|Improved|Fixed|Changed|Removed> ...` trailer (8 to 18 words) to a user-visible commit, or `Release-Note: none` for internal work.",
  );
  process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === NodeURL.pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch {
    // Fail open: a broken guard must never block a commit.
  }
}
