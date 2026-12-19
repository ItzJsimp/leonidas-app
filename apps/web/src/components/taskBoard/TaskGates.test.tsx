import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { TaskGates } from "./TaskGates";
import type { TaskView } from "./taskBoard.logic";
import type { TaskActions } from "./taskBoard.types";
import type { LiveSubStep } from "./useLiveSubSteps";

let live: ReadonlyArray<LiveSubStep> = [];
vi.mock("./useLiveSubSteps", () => ({ useLiveSubSteps: () => live }));

const task = {
  id: "t1",
  gates: [
    { item: 1, text: "write the code", done: true },
    { item: 2, text: "wire the button", done: false },
    { item: 3, text: "ship it", done: false },
  ],
} as unknown as TaskView;
const actions = { canEdit: false } as unknown as TaskActions;
const html = () => renderToStaticMarkup(<TaskGates task={task} actions={actions} busy={false} />);

describe("TaskGates live plan", () => {
  beforeEach(() => {
    live = [];
  });

  it("shows no live steps when no chat works on the card", () => {
    const out = html();
    expect(out).not.toContain("Live steps");
    expect(out).not.toContain("aria-current");
  });

  it("puts each step under its gate and marks the first open gate as current", () => {
    live = [
      { text: "Gate 3: run the checks", status: "pending" },
      { text: "read the file", status: "inProgress" },
      { text: "Gate 1: wrote the code", status: "completed" },
    ];
    const out = html();
    expect(out).toContain('aria-label="Live steps for item 2"');
    expect(out).toContain("Now: read the file");
    expect(out).toContain('aria-label="Live steps for item 3"');
    expect(out).toContain("run the checks");
    expect(out).toContain("wrote the code");
    expect(out.match(/aria-current="step"/g)).toHaveLength(1);
    expect(out.indexOf("Live steps for item 2")).toBeGreaterThan(out.indexOf("wire the button"));
    expect(out.indexOf("Live steps for item 2")).toBeLessThan(out.indexOf("ship it"));
  });
});
