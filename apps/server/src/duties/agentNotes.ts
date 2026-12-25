// @effect-diagnostics nodeBuiltinImport:off - the notes are one small JSON file in the state folder.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import { redactSecrets } from "@t3tools/shared/userError";

import { keepDamagedCopy } from "../damagedFile.ts";

/** Newest lessons kept per agent. */
const MAX_LESSONS = 20;
const MAX_PER_RUN = 3;
const MAX_CHARS = 200;

/** Lessons per agent id, oldest first. */
type Notes = Readonly<Record<string, ReadonlyArray<string>>>;

/** Kept apart from duties.json, so a delete never waits for, or loses to, a running tick. */
export const notesFileOf = (dutyStateFile: string) =>
  NodePath.join(NodePath.dirname(dutyStateFile), "duty-lessons.json");

export function readNotes(file: string): Notes {
  if (!NodeFS.existsSync(file)) return {};
  try {
    return JSON.parse(NodeFS.readFileSync(file, "utf8")) as Notes;
  } catch {
    keepDamagedCopy(file);
    return {};
  }
}

function writeNotes(file: string, notes: Notes): void {
  NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
  NodeFS.writeFileSync(`${file}.tmp`, `${JSON.stringify(notes, null, 2)}\n`);
  NodeFS.renameSync(`${file}.tmp`, file);
}

// A long run of letters and digits is likely a key or a hash, not advice.
const KEY_LIKE = /(?=[\w+=-]*\d)[\w+=-]{32,}/;

/** The `Lesson:` lines of a run's last reply. A long line or a likely secret is dropped whole. */
export function parseLessons(reply: string): string[] {
  return reply
    .split(/\r?\n/)
    .flatMap((line) => {
      const found = /^\s*(?:[-*]\s+)?(?:\*\*)?Lesson(?:\*\*)?:(?:\*\*)?(.*)$/i.exec(line)?.[1];
      const text = found?.trim() ?? "";
      const safe = text.length <= MAX_CHARS && redactSecrets(text) === text && !KEY_LIKE.test(text);
      return text !== "" && safe ? [text] : [];
    })
    .slice(0, MAX_PER_RUN);
}

/** A lesson learned again moves to the newest place. */
export function addLessons(file: string, agentId: string, lessons: ReadonlyArray<string>): void {
  if (lessons.length === 0) return;
  const notes = readNotes(file);
  const kept = (notes[agentId] ?? []).filter((line) => !lessons.includes(line));
  writeNotes(file, { ...notes, [agentId]: [...kept, ...new Set(lessons)].slice(-MAX_LESSONS) });
}

export function removeLesson(file: string, agentId: string, lesson: string): void {
  const notes = readNotes(file);
  writeNotes(file, {
    ...notes,
    [agentId]: (notes[agentId] ?? []).filter((line) => line !== lesson),
  });
}

/** The first message of one Duty run: the agent's notes first, then the job. */
export function dutyPrompt(input: {
  readonly agentId: string;
  readonly stage: string;
  readonly slug: string;
  readonly lessons: ReadonlyArray<string>;
  readonly error?: string;
}): string {
  return [
    ...(input.lessons.length === 0
      ? []
      : ["Lessons from your earlier runs:", ...input.lessons.map((line) => `- ${line}`), ""]),
    `You are the ${input.agentId} agent on duty for stage "${input.stage}".`,
    `Do task card ${input.slug}: read it with leo_board_task_get, work to each Done when item, and tick each one you prove with leo_board_task_update.`,
    ...(input.error === undefined
      ? []
      : [`The last run failed with: ${input.error}. Fix that first.`]),
    "End your last reply with 0 to 3 lines that start with `Lesson:`. Each is one short line that helps your next run. Never put a secret, a token or file contents in a lesson.",
  ].join("\n");
}
