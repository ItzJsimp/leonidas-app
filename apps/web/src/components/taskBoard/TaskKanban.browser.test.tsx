import "~/index.css";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import type { TaskView } from "./taskBoard.logic";
import type { TaskActions, TaskContext } from "./taskBoard.types";
import { TaskKanbanView } from "./TaskKanban";

vi.mock("~/state/environments", async (original) => ({
  ...(await original<object>()),
  usePrimaryEnvironmentId: () => null,
}));
vi.mock("~/state/query", async (original) => ({
  ...(await original<object>()),
  useEnvironmentQuery: () => ({ data: null }),
}));
vi.mock("~/components/workspace/useActiveAiosWorkspace", () => ({
  useActiveAiosWorkspace: () => ({ scope: {}, scopeReady: false }),
}));
vi.mock("./dutyRuns", () => ({ useDutyRuns: () => new Map() }));

const task = (id: string, status: TaskView["status"], section = "shop"): TaskView =>
  ({ id, title: `Task ${id}`, status, section, project: section, priority: "high" }) as TaskView;
const TASKS = [
  task("a", "todo"),
  task("b", "todo"),
  task("c", "review", "studio"),
  task("d", "done"),
];

async function board(over: Partial<Parameters<typeof TaskKanbanView>[0]> = {}) {
  await page.viewport(1300, 800);
  const spies = {
    setStatus: vi.fn(),
    onMoveRow: vi.fn(),
    onAdd: vi.fn(),
    onFoldedChange: vi.fn(),
    onSelect: vi.fn(),
  };
  const sections = ["shop", "studio"].map((slug) => ({
    slug,
    name: slug === "shop" ? "Shop" : "Studio",
    open: 1,
    projectId: null,
    repository: null,
    tasks: TASKS.filter((item) => item.section === slug),
  }));
  const screen = await render(
    <div style={{ height: 700 }}>
      <TaskKanbanView
        tasks={TASKS}
        sections={sections}
        groupBy="none"
        overrides={{}}
        onOverridesChange={() => {}}
        folded={["done"]}
        columns={["status", "priority", "project"]}
        colorRules={[]}
        manual={false}
        context={
          {
            team: [],
            now: 0,
            projects: [{ slug: "shop", name: "Shop" }],
            properties: { byProject: {} },
          } as unknown as TaskContext
        }
        actions={
          {
            setStatus: spies.setStatus,
            isBusy: () => false,
            canSendToAgent: () => false,
          } as unknown as TaskActions
        }
        selectedId={null}
        empty={{} as never}
        {...spies}
        {...over}
      />
    </div>,
  );
  return { ...spies, [Symbol.asyncDispose]: () => screen[Symbol.asyncDispose]() };
}

const card = (id: string) => document.querySelector<HTMLElement>(`[data-task-id="${id}"]`)!;
/** Drags a card over a target at a height, runs `during`, then drops it. */
async function drag(id: string, target: Element, y: number, during?: () => void) {
  const dataTransfer = new DataTransfer();
  const fire = (type: string, node: Element) =>
    node.dispatchEvent(
      new DragEvent(type, { bubbles: true, cancelable: true, clientY: y, dataTransfer }),
    );
  fire("dragstart", card(id));
  fire("dragover", target);
  await new Promise((resolve) => setTimeout(resolve, 50));
  during?.();
  fire("drop", target);
}
const top = (id: string) => card(id).getBoundingClientRect().top + 2;

describe("TaskKanbanView", () => {
  it("reorders inside a column, and shows the drop line only there", async () => {
    await using spies = await board();
    await drag("b", card("a"), top("a"), () => {
      expect(card("a").className).toContain("before:-top-1.5");
    });
    expect(spies.onMoveRow).toHaveBeenCalledWith(["a", "b"], "b", 0);
    expect(spies.setStatus).not.toHaveBeenCalled();
    await drag("a", card("c"), top("c"), () => {
      expect(card("c").className).not.toContain("before:-top-1.5");
    });
    expect(spies.onMoveRow).toHaveBeenCalledTimes(1);
    expect(spies.setStatus).toHaveBeenCalledWith(TASKS[0], "review");
  });

  it("sets the status and the place under the manual sort", async () => {
    await using spies = await board({ manual: true });
    await drag("a", card("c"), top("c"));
    expect(spies.onMoveRow).toHaveBeenCalledWith(["c"], "a", 0);
    expect(spies.setStatus).toHaveBeenCalledWith(TASKS[0], "review");
  });

  it("takes a drop on a folded column and opens it on a click", async () => {
    await using spies = await board();
    const rail = page.getByRole("button", { name: "Open the Done column, 1 tasks" });
    await drag("a", rail.element(), 300);
    expect(spies.setStatus).toHaveBeenCalledWith(TASKS[0], "done");
    await userEvent.click(rail);
    expect(spies.onFoldedChange).toHaveBeenCalledWith([]);
  });

  it("adds a task with the column's status", async () => {
    await using spies = await board();
    await userEvent.click(page.getByRole("button", { name: "Add task" }).nth(1));
    expect(spies.onAdd).toHaveBeenCalledWith({ status: "in_progress" });
    expect(spies.onSelect).not.toHaveBeenCalled();
  });

  it("moves a card with Alt and an arrow key", async () => {
    await using spies = await board();
    card("b").querySelector<HTMLElement>("[data-card-title]")!.focus();
    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(spies.onMoveRow).toHaveBeenCalledWith(["a", "b"], "b", 0);
  });

  it("groups into project rows, and refuses a drop in another row", async () => {
    await using spies = await board({ groupBy: "project" });
    await expect.element(page.getByRole("button", { name: "Shop 3" })).toBeVisible();
    await drag("a", card("c"), top("c"));
    expect(spies.setStatus).not.toHaveBeenCalled();
    expect(card("c").textContent).not.toContain("Studio");
  });
});
