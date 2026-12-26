import { describe, expect, it } from "vite-plus/test";

import { commandProgress } from "./commandProgress";

describe("commandProgress", () => {
  it.each([
    ["rendered 411 of 640 frames\nrendered 412 of 640 frames\n", { done: 412, total: 640 }],
    ["[3/12] Compiling app", { done: 3, total: 12 }],
    ["judged 1,200/4,000", { done: 1200, total: 4000 }],
    ["Receiving objects:  12%\rReceiving objects:  45%", { done: 45, total: 100 }],
    ["[#######>    ] 58.4%", { done: 58, total: 100 }],
  ])("reads %j", (output, progress) => {
    expect(commandProgress(output)).toEqual(progress);
  });

  it.each([
    "",
    "12/26/2026 started",
    "reading src/3/12/file.ts",
    "CPU 45%",
    "attempt 5 of 3",
    "10:03/11 ok",
    `4 of 9\n${"plain line\n".repeat(5)}`,
  ])("finds none in %j", (output) => {
    expect(commandProgress(output)).toBeNull();
  });
});
