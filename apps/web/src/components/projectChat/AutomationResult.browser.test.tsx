import "~/index.css";

import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { AutomationResult } from "./AutomationResult";

const result = (report: string | null) => (
  <AutomationResult
    row={<button type="button">Open Nightly review</button>}
    report={report}
    renderText={(text) => <p className="whitespace-pre-line">{text}</p>}
  />
);

it("shows a short report in full", async () => {
  await using screen = await render(result("Two branches are stale."));
  await expect.element(screen.getByText("Two branches are stale.")).toBeVisible();
  expect(screen.container.querySelectorAll("button")).toHaveLength(1);
});

it("starts a long report folded and opens it on request", async () => {
  await using screen = await render(
    result(Array.from({ length: 20 }, (_, index) => `Branch ${index} is stale.`).join("\n")),
  );
  const height = () => screen.container.querySelector("p")!.parentElement!.clientHeight;
  const folded = height();
  await screen.getByRole("button", { name: "Show more" }).click();
  await expect.element(screen.getByRole("button", { name: "Show less" })).toBeVisible();
  expect(height()).toBeGreaterThan(folded);
});

it("keeps a failed run to its row", async () => {
  await using screen = await render(result(null));
  expect(screen.container.textContent).toBe("Open Nightly review");
});
