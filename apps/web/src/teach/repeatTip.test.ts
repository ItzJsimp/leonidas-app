import { beforeEach, expect, it, vi } from "vite-plus/test";

import { questionWords } from "./repeatTip.logic";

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
