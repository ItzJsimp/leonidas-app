import { beforeEach, expect, it, vi } from "vite-plus/test";

import { messageKey, questionWords, taskWords, tipKind, tipMayShow } from "./repeatTip.logic";

/** A fresh import is an app restart: the store loads what it saved. */
async function startApp() {
  vi.resetModules();
  return (await import("./repeatTipStore")).useRepeatTipStore;
}

const QUESTION = "What is on my calendar today?";
const day = (date: number) => new Date(2026, 11, date, 8);

const saved = new Map<string, string>();
const localStorage = {
  getItem: (key: string) => saved.get(key) ?? null,
  setItem: (key: string, value: string) => void saved.set(key, value),
  removeItem: (key: string) => void saved.delete(key),
};

beforeEach(() => {
  saved.clear();
  vi.stubGlobal("window", { localStorage });
});

it("shows the tip on the third day of the same question, not on the second", async () => {
  const store = await startApp();
  store.getState().asked("chat", QUESTION, day(1));
  store.getState().asked("chat", QUESTION, day(1));
  store.getState().asked("chat", QUESTION, day(1));
  expect(store.getState().pending).toBeNull();
  store.getState().asked("chat", "what's on my calendar today", day(2));
  expect(store.getState().pending).toBeNull();
  store.getState().asked("chat", QUESTION, day(3));
  expect(store.getState().pending).toMatchObject({ threadKey: "chat", question: QUESTION });
});

it("never offers it again after Not now and an app restart", async () => {
  let store = await startApp();
  for (const date of [1, 2, 3]) store.getState().asked("chat", QUESTION, day(date));
  store.getState().answer(store.getState().pending!.words);
  expect(store.getState().pending).toBeNull();

  store = await startApp();
  for (const date of [4, 5, 6, 7]) store.getState().asked("chat", QUESTION, day(date));
  expect(store.getState().pending).toBeNull();
});

it("saves the main words and days, never the message itself", async () => {
  const store = await startApp();
  for (const date of [1, 2, 3]) store.getState().asked("chat", QUESTION, day(date));
  const saved = localStorage.getItem("leonidas:repeat-tip:v1")!;
  expect(saved).toContain("calendar");
  expect(saved).not.toContain(QUESTION);
});

it("counts only short plain questions", () => {
  expect(questionWords("What is on my calendar today?")).toEqual(["calendar", "today"]);
  expect(questionWords("yes do it")).toBeNull();
  expect(questionWords("/compact now please?")).toBeNull();
  expect(questionWords("Fix the login page")).toBeNull();
  expect(questionWords(`what is ${"long ".repeat(60)}?`)).toBeNull();
});

const MESSAGE = "Rewrite my weekly update in a friendly tone";
const FILES = [{ name: "budget.xlsx", sizeBytes: 5000 }];

it("offers a skill on the third day of the same message, not before", async () => {
  const store = await startApp();
  store.getState().asked("chat", MESSAGE, day(1));
  store.getState().asked("chat", "rewrite my weekly update, in a friendly tone.", day(2));
  expect(store.getState().pending).toBeNull();
  store.getState().asked("chat", MESSAGE, day(3));
  expect(store.getState().pending).toMatchObject({ threadKey: "chat" });
  expect(tipKind(store.getState().pending!.words)).toBe("message");
});

it("offers the project folder on the third send of the same files, not before", async () => {
  const store = await startApp();
  store.getState().asked("chat", "look at this", day(1), FILES);
  store.getState().asked("chat", "and this", day(1), FILES);
  expect(store.getState().pending).toBeNull();
  store.getState().asked("chat", "again", day(2), FILES);
  expect(tipKind(store.getState().pending!.words)).toBe("files");
  store.getState().answer(store.getState().pending!.words);
  store.getState().asked("chat", "once more", day(3), FILES);
  expect(store.getState().pending).toBeNull();
});

it("never counts different files, a short message or a question as these repeats", async () => {
  const store = await startApp();
  for (const name of ["a.txt", "b.txt", "c.txt"]) {
    store.getState().asked("chat", "see", day(1), [{ name, sizeBytes: 10 }]);
  }
  for (let i = 0; i < 3; i += 1) store.getState().asked("chat", "yes do it", day(1));
  expect(store.getState().pending).toBeNull();
  expect(messageKey(QUESTION)).toBeNull();
  expect(messageKey("/compact now please thanks")).toBeNull();
});

it("saves only a short key for a message or files, never the text or file name", async () => {
  const store = await startApp();
  for (let i = 0; i < 3; i += 1) store.getState().asked("chat", MESSAGE, day(1), []);
  for (let i = 0; i < 3; i += 1) store.getState().asked("chat", "x", day(1), FILES);
  const record = localStorage.getItem("leonidas:repeat-tip:v1")!;
  expect(record).not.toContain("weekly");
  expect(record).not.toContain("budget");
});

it("never shows a tip while the user types, while a window is open or while paused", () => {
  const ready = { pending: true, typing: false, held: false, paused: false };
  expect(tipMayShow(ready)).toBe(true);
  expect(tipMayShow({ ...ready, typing: true })).toBe(false);
  expect(tipMayShow({ ...ready, held: true })).toBe(false);
  expect(tipMayShow({ ...ready, paused: true })).toBe(false);
  expect(tipMayShow({ ...ready, pending: false })).toBe(false);
});

const TASK = (what: string) => `Draft the notes from my call with ${what} today`;

/** Sends each text as the first message of a new chat, one a day. */
async function startChats(texts: readonly string[], days = texts.map((_, i) => i + 1)) {
  const store = await startApp();
  texts.forEach((text, i) => store.getState().asked(`chat-${i}`, text, day(days[i]!), [], true));
  return store;
}

it("offers a skill when chats start with the same kind of task on 3 days", async () => {
  const store = await startChats([TASK("Anna"), TASK("Ben")]);
  expect(store.getState().pending).toBeNull();
  store.getState().asked("chat", TASK("Carla"), day(3), [], true);
  expect(store.getState().pending).toMatchObject({ threadKey: "chat" });
  expect(tipKind(store.getState().pending!.words)).toBe("task");
  store.getState().answer(store.getState().pending!.words);
  store.getState().asked("chat", TASK("Dan"), day(4), [], true);
  expect(store.getState().pending).toBeNull();
});

it("never offers a skill for different tasks that only start with the same words", async () => {
  const store = await startChats([
    "Fix the sidebar so finished chats show a check icon",
    "Fix the sidebar scroll jump after a window resize",
    "Fix the sidebar colors in the light theme on phones",
  ]);
  expect(store.getState().pending).toBeNull();
});

it("never offers a skill for a retry or a batch on one day", async () => {
  const store = await startChats(
    [TASK("Anna"), TASK("Ben"), TASK("Carla"), TASK("Dan")],
    [1, 1, 1, 1],
  );
  for (let i = 0; i < 4; i += 1) store.getState().asked("chat", MESSAGE, day(1));
  expect(store.getState().pending).toBeNull();
});

it("never counts a follow-up in a chat as a new task", async () => {
  const store = await startApp();
  ["Anna", "Ben", "Carla"].forEach((who, i) =>
    store.getState().asked("chat", TASK(who), day(i + 1)),
  );
  expect(store.getState().pending).toBeNull();
});

it("never offers a skill for a go-ahead, a question or a task that already uses a skill", () => {
  for (const text of [
    "Yes, go ahead and continue with the next step",
    "Looks good, let's keep going and do all of them",
    "I want to make sure these things are done",
    "/release-notes write the notes for today's build",
    "Use $release-notes to write the notes for today's build",
  ]) {
    expect(messageKey(text)).toBeNull();
    expect(taskWords(text)).toBeNull();
  }
  expect(taskWords(QUESTION)).toBeNull();
});

it("drops the old first-words counts and keeps old answers", async () => {
  const old = [
    { words: ["start", "abc"], days: [], count: 2 },
    { words: ["files", "def"], days: [], count: 3, answered: true },
  ];
  localStorage.setItem(
    "leonidas:repeat-tip:v1",
    JSON.stringify({ state: { questions: old, answeredKeys: ["k"] }, version: 0 }),
  );
  const store = await startApp();
  expect(store.getState().questions).toEqual([old[1]]);
  expect(store.getState().answeredKeys).toEqual(["k"]);
});

it("saves only short keys for a task, never the words", async () => {
  await startChats([TASK("Anna"), TASK("Ben"), TASK("Carla")]);
  expect(localStorage.getItem("leonidas:repeat-tip:v1")!).not.toContain("draft");
});
