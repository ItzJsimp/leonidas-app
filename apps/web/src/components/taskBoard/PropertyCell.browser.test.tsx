import "~/index.css";
import type { TaskProperty } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { PropertyCell } from "./PropertyCell";
import { PropertyForm } from "./PropertyForm";

const cell = (property: TaskProperty, value: string | string[] | undefined) => {
  const onChange = vi.fn();
  return {
    onChange,
    view: (
      <PropertyCell
        property={property}
        value={value}
        team={[]}
        member="Ann"
        disabled={false}
        onChange={onChange}
      />
    ),
  };
};

describe("PropertyCell", () => {
  it("refuses text in a number, then saves a number on Enter", async () => {
    const { view, onChange } = cell({ key: "x_n", label: "Budget", type: "number" }, undefined);
    const screen = await render(view);
    await userEvent.click(screen.getByRole("button", { name: "Budget: empty. Change" }));
    const field = page.getByLabelText("Budget", { exact: true });
    await userEvent.fill(field, "12kg");
    await userEvent.keyboard("{Enter}");
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("Enter a number, such as 12.5.");
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.fill(field, "12.5");
    await userEvent.keyboard("{Enter}");
    expect(onChange).toHaveBeenCalledWith("12.5");
  });

  it("saves every multi-select pick once, when the menu closes", async () => {
    const property = { key: "x_m", label: "Tags", type: "multi_select", options: ["A", "B", "C"] };
    const { view, onChange } = cell(property as TaskProperty, ["C"]);
    const screen = await render(view);
    await userEvent.click(screen.getByRole("button", { name: "Tags: C. Change" }));
    await userEvent.click(page.getByRole("menuitemcheckbox", { name: "A" }));
    await userEvent.click(page.getByRole("menuitemcheckbox", { name: "B" }));
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(onChange).toHaveBeenCalledWith(["A", "B", "C"]);
  });

  it("clears a select and a checkbox", async () => {
    const select = cell({ key: "x_s", label: "Size", type: "select", options: ["Big"] }, "Big");
    const first = await render(select.view);
    await userEvent.click(first.getByRole("button", { name: "Size: Big. Change" }));
    await userEvent.click(page.getByRole("menuitem", { name: "Clear" }));
    expect(select.onChange).toHaveBeenCalledWith(null);
    const box = cell({ key: "x_c", label: "Paid", type: "checkbox" }, "true");
    const second = await render(box.view);
    await userEvent.click(second.getByRole("checkbox", { name: "Paid" }));
    expect(box.onChange).toHaveBeenCalledWith(null);
  });
});

describe("PropertyForm", () => {
  const form = (key: string | null, onSave: () => Promise<string | null>, onClose = vi.fn()) => (
    <PropertyForm
      target={{ key, slug: "app", anchor: null }}
      byProject={{ app: [{ key: "x_size", label: "Size", type: "number" }] }}
      projects={[]}
      countValues={() => 2}
      onSave={onSave}
      onClose={onClose}
    />
  );

  it("adds a text property and keeps the form open when the save fails", async () => {
    const onClose = vi.fn();
    const onSave = vi.fn().mockResolvedValueOnce("Already used.").mockResolvedValue(null);
    await render(form(null, onSave, onClose));
    const add = page.getByRole("button", { name: "Add property" });
    await userEvent.click(add);
    await expect.element(page.getByRole("alert")).toHaveTextContent("Enter a name.");
    await userEvent.fill(page.getByLabelText("Name", { exact: true }), " Region ");
    await userEvent.click(add);
    await expect.element(page.getByRole("alert")).toHaveTextContent("Already used.");
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(add);
    await vi.waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onSave).toHaveBeenLastCalledWith({
      projectSlug: "app",
      key: null,
      property: { label: "Region", type: "text" },
    });
  });

  it("asks before a delete and says how many tasks lose a value", async () => {
    const onSave = vi.fn().mockResolvedValue(null);
    await render(form("x_size", onSave));
    await userEvent.click(page.getByRole("button", { name: "Delete" }));
    await expect
      .element(page.getByText("2 tasks lose their values.", { exact: false }))
      .toBeVisible();
    expect(onSave).not.toHaveBeenCalled();
    await userEvent.click(page.getByRole("button", { name: "Delete property" }));
    expect(onSave).toHaveBeenCalledWith({ projectSlug: "app", key: "x_size", property: null });
  });
});
