import "~/index.css";
import { render } from "../../../test/render";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { useImagesCatalog } from "./useImagesCatalog";
import { WorkbenchView } from "./WorkbenchView";

function Harness() {
  const api = useImagesCatalog();
  return <WorkbenchView api={api} onChange={() => undefined} />;
}

describe("WorkbenchView expand", () => {
  it("expands a picture from the Expand tool", async () => {
    await page.viewport(390, 844);
    await render(<Harness />);
    const versions = page.getByText(/\d+ versions/);
    await expect.element(versions).toBeVisible();
    const before = Number(versions.element().textContent?.match(/\d+/)?.[0]);

    await userEvent.click(page.getByRole("navigation", { name: "Edit tools" }).getByText("Expand"));
    const form = page.getByRole("form", { name: "Edit settings" });
    const apply = form.getByRole("button", { name: "Expand", exact: true });
    await expect.element(apply).toBeDisabled();
    await userEvent.click(form.getByRole("button", { name: "Top" }));
    await userEvent.fill(
      form.getByRole("textbox", { name: "What to draw in the new area" }),
      "more sky",
    );
    await expect.element(apply).toBeEnabled();
    const root = document.documentElement;
    expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
    await userEvent.click(apply);

    await expect
      .poll(() => Number(versions.element().textContent?.match(/\d+/)?.[0]), { timeout: 6000 })
      .toBe(before + 1);
  });
});
