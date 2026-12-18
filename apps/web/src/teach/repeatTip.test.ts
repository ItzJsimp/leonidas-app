import { beforeEach, expect, it, vi } from "vite-plus/test";

import { messageKey, questionWords, startKey, tipKind, tipMayShow } from "./repeatTip.logic";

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

it("offers a skill on the third send of the same message, not before", async () => {
  const store = await startApp();
  store.getState().asked("chat", MESSAGE, day(1));
  store.getState().asked("chat", "rewrite my weekly update, in a friendly tone.", day(1));
  expect(store.getState().pending).toBeNull();
  store.getState().asked("chat", MESSAGE, day(1));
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

it("offers a skill on the third task started by hand, not on the second", async () => {
  const store = await startApp();
  store.getState().asked("chat", TASK("Anna"), day(1));
  store.getState().asked("chat", TASK("Ben"), day(1));
  expect(store.getState().pending).toBeNull();
  store.getState().asked("chat", TASK("Carla"), day(2));
  expect(store.getState().pending).toMatchObject({ threadKey: "chat" });
  expect(tipKind(store.getState().pending!.words)).toBe("start");
  store.getState().answer(store.getState().pending!.words);
  store.getState().asked("chat", TASK("Dan"), day(3));
  expect(store.getState().pending).toBeNull();
});

it("never counts a repeated message, a vague start, a short message or a question as a task", async () => {
  const store = await startApp();
  for (let i = 0; i < 2; i += 1) store.getState().asked("chat", TASK("Anna"), day(1));
  expect(store.getState().pending).toBeNull();
  for (const end of ["one", "two", "three"]) {
    store.getState().asked("chat", `I want to ask about ${end} thing here`, day(1));
    store.getState().asked("chat", `Fix ${end}`, day(1));
  }
  expect(store.getState().pending).toBeNull();
  expect(startKey(QUESTION)).toBeNull();
  expect(startKey("I want to ask about the thing here")).toBeNull();
  expect(startKey(TASK("Anna"))).toBe(startKey(TASK("Ben")));
});

it("holds the task tip while the user types", async () => {
  const store = await startApp();
  for (const who of ["Anna", "Ben", "Carla"]) store.getState().asked("chat", TASK(who), day(1));
  const waiting = store.getState().pending !== null;
  expect(tipMayShow({ pending: waiting, typing: true, held: false, paused: false })).toBe(false);
  expect(tipMayShow({ pending: waiting, typing: false, held: false, paused: false })).toBe(true);
});

it("saves only a short key for a task, never the words", async () => {
  const store = await startApp();
  for (const who of ["Anna", "Ben", "Carla"]) store.getState().asked("chat", TASK(who), day(1));
  expect(localStorage.getItem("leonidas:repeat-tip:v1")!).not.toContain("draft");
});
