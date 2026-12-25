// @effect-diagnostics nodeBuiltinImport:off - the notes live in a temp file.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { addLessons, dutyPrompt, parseLessons, readNotes, removeLesson } from "./agentNotes.ts";

const notesFile = () =>
  NodePath.join(NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "duty-notes-")), "n.json");
const promptWith = (lessons: ReadonlyArray<string>) =>
  dutyPrompt({ agentId: "builder", stage: "todo", slug: "a", lessons });

describe("agent lessons", () => {
  it("keeps the newest 20", () => {
    const file = notesFile();
    for (let i = 0; i < 25; i += 1) addLessons(file, "builder", [`lesson ${i}`]);
    const kept = readNotes(file)["builder"]!;
    expect(kept).toHaveLength(20);
    expect([kept[0], kept.at(-1)]).toEqual(["lesson 5", "lesson 24"]);
  });

  it("puts the notes at the top of the prompt", () => {
    expect(promptWith(["run tests first"])).toMatch(
      /^Lessons from your earlier runs:\n- run tests first\n/,
    );
    expect(promptWith([])).toMatch(/^You are the builder agent/);
  });

  it("drops a deleted lesson from the next prompt", () => {
    const file = notesFile();
    addLessons(file, "builder", ["wrong advice", "good advice"]);
    removeLesson(file, "builder", "wrong advice");
    const prompt = promptWith(readNotes(file)["builder"]!);
    expect(prompt).toContain("good advice");
    expect(prompt).not.toContain("wrong advice");
  });

  it("takes at most 3 marked lines, and drops long lines and likely secrets", () => {
    const reply = [
      "Done.",
      "Lesson: one",
      "- **Lesson:** two",
      `Lesson: ${"x ".repeat(150)}`,
      "Lesson: use token=abc123",
      "Lesson: the key is AKIA1234567890ABCDEF1234567890XY",
      "Lesson: three",
      "Lesson: four",
    ].join("\n");
    expect(parseLessons(reply)).toEqual(["one", "two", "three"]);
  });
});
