import "~/index.css";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";

vi.mock("./useLiveSubSteps", () => ({
  useLiveSubSteps: () => [
    { text: `Gate 2: ${"unbroken".repeat(30)}`, status: "inProgress" },
    { text: "read the file", status: "pending" },
  ],
}));

import { TaskGates } from "./TaskGates";
import type { TaskView } from "./taskBoard.logic";
import type { TaskActions } from "./taskBoard.types";

const task = {
  id: "t1",
  gates: [
    { item: 1, text: "write the code", done: true },
    { item: 2, text: "wire the button", done: false },
  ],
} as unknown as TaskView;

describe("TaskGates live plan in a phone column", () => {
  it("stays inside a 390 px column with a long unbroken step", async () => {
    const screen = await render(
      <div data-testid="column" style={{ width: 390 }}>
        <TaskGates
          task={task}
          actions={{ canEdit: false } as unknown as TaskActions}
          busy={false}
        />
      </div>,
    );
    const column = screen.container.querySelector<HTMLElement>('[data-testid="column"]')!;
    expect(column.querySelector('[aria-label="Live steps for item 2"]')).not.toBeNull();
    expect(column.scrollWidth).toBeLessThanOrEqual(390);
  });
});
