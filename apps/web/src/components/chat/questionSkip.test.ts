import { expect, it } from "vite-plus/test";

import { type QuestionSkipPorts, skipQuestionsForMessage } from "./questionSkip";

type Ports = QuestionSkipPorts<string, string>;

function setup(overrides: Partial<Ports> = {}) {
  const calls: string[] = [];
  const ports: Ports = {
    read: (request) => `${request} note`,
    blockReason: () => null,
    blocked: (reason) => calls.push(`blocked ${reason}`),
    takeFiles: (request) => calls.push(`take ${request}`),
    restoreFiles: (request) => calls.push(`restore ${request}`),
    skip: async (request) => {
      calls.push(`skip ${request}`);
      return true;
    },
    save: async (content) => {
      calls.push(`save ${content}`);
      return true;
    },
    keepInMessage: (content) => calls.push(`keep ${content}`),
    ...overrides,
  };
  return { calls, run: (...requests: string[]) => skipQuestionsForMessage(ports, requests) };
}

it("takes the files, closes the question, then saves what the user wrote", async () => {
  const { calls, run } = setup();
  expect(await run("a")).toBe(true);
  expect(calls).toEqual(["take a", "skip a", "save a note"]);
});

it("saves nothing for an untouched card", async () => {
  const { calls, run } = setup({ read: () => null });
  expect(await run("a")).toBe(true);
  expect(calls).toEqual(["take a", "skip a"]);
});

it("puts the files back and saves no copy when the skip fails", async () => {
  for (const skip of [async () => false, async () => Promise.reject(new Error("offline"))]) {
    const { calls, run } = setup({ skip });
    expect(await run("a")).toBe(false);
    expect(calls).toEqual(["take a", "restore a"]);
  }
});

it("leaves a question that already closed alone when a later one fails", async () => {
  const { calls, run } = setup({ skip: async (request) => request === "a" });
  expect(await run("a", "b")).toBe(false);
  expect(calls).toEqual(["take a", "save a note", "take b", "restore b"]);
});

it("keeps the text in the message when it cannot be saved", async () => {
  const { calls, run } = setup({ save: async () => false });
  expect(await run("a")).toBe(false);
  expect(calls.at(-1)).toBe("keep a note");
});

it("changes nothing while a file still uploads on any card", async () => {
  const { calls, run } = setup({
    blockReason: (content) => (content === "b note" ? "uploading" : null),
  });
  expect(await run("a", "b")).toBe(false);
  expect(calls).toEqual(["blocked uploading"]);
});
