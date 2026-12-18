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

describe("WorkbenchView fill", () => {
  it("adds a version after a mask fill finishes", async () => {
    await render(<Harness />);
    const versions = page.getByText(/\d+ versions/);
    await expect.element(versions).toBeVisible();
    const before = Number(versions.element().textContent?.match(/\d+/)?.[0]);

    await userEvent.click(page.getByRole("application", { name: "Edit mask brush" }));
    await userEvent.fill(
      page.getByRole("textbox", { name: "Image edit instructions" }),
      "a red flower",
    );
    await userEvent.click(page.getByRole("button", { name: "Fill selection" }));

    await expect
      .poll(() => Number(versions.element().textContent?.match(/\d+/)?.[0]), { timeout: 6000 })
      .toBe(before + 1);
  });
});
