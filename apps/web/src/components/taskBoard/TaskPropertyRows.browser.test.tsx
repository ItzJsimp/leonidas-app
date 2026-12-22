import "~/index.css";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { DateRow, SelectRow } from "./TaskPropertyRows";

const items = [
  { value: "todo", label: "To do" },
  { value: "done", label: "Done" },
];

describe("task property rows", () => {
  it("opens a select on Enter, saves a pick, and cancels with Esc", async () => {
    const onChange = vi.fn();
    const screen = await render(
      <dl>
        <SelectRow label="Status" value="todo" items={items} onChange={onChange} />
      </dl>,
    );
    const value = screen.getByRole("combobox", { name: "Status" });
    await expect.element(value).toHaveTextContent("To do");

    (value.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Escape}");
    expect(onChange).not.toHaveBeenCalled();
    await expect.element(value).toHaveFocus();

    await userEvent.click(value);
    await userEvent.click(screen.getByRole("option", { name: "Done" }));
    expect(onChange).toHaveBeenCalledWith("done");
  });

  it("saves a date on Enter, drops it on Esc, and shows Empty with no date", async () => {
    const onCommit = vi.fn();
    const screen = await render(
      <dl>
        <DateRow label="Due" value="" onCommit={onCommit} />
      </dl>,
    );
    const trigger = screen.getByRole("button", { name: "Due" });
    await expect.element(trigger).toHaveTextContent("Empty");

    await userEvent.click(trigger);
    const field = page.getByLabelText("Due date");
    await userEvent.fill(field, "2026-12-30");
    await userEvent.keyboard("{Escape}");
    expect(onCommit).not.toHaveBeenCalled();
    await expect.element(trigger).toHaveFocus();

    await userEvent.click(trigger);
    await userEvent.fill(page.getByLabelText("Due date"), "2026-12-30");
    await userEvent.keyboard("{Enter}");
    expect(onCommit).toHaveBeenCalledWith("2026-12-30");
  });

  it("makes each row 44 px tall at 390 px with no sideways scroll", async () => {
    await page.viewport(390, 800);
    const screen = await render(
      <div data-testid="column" style={{ width: 390 }}>
        <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)]">
          <SelectRow label="Status" value="todo" items={items} onChange={() => {}} />
        </dl>
      </div>,
    );
    const column = screen.container.querySelector<HTMLElement>('[data-testid="column"]')!;
    const trigger = screen.getByRole("combobox", { name: "Status" }).element() as HTMLElement;
    expect(column.scrollWidth).toBeLessThanOrEqual(390);
    expect(trigger.getBoundingClientRect().height).toBe(44);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(390);
  });
});
