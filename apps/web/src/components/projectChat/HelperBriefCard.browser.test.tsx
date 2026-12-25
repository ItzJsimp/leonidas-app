import "~/index.css";

import { parseHelperBrief } from "@t3tools/shared/helperBrief";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { HelperBriefCard } from "./HelperBriefCard";

const brief = parseHelperBrief(
  "Goal: The total is right with a coupon.\nContext: The checkout page\nLimits: Do not change prices\nDone when: The checkout tests pass",
)!;
const card = (width: number) => (
  <div className="bg-background text-foreground" style={{ width }}>
    <HelperBriefCard brief={brief} time="3:42 PM" renderText={(text) => <p>{text}</p>} />
  </div>
);

it("shows the whole brief on a desktop, and keeps the goal when it is folded", async () => {
  await page.viewport(1280, 800);
  await using screen = await render(card(600));
  await expect.element(screen.getByText("Do not change prices")).toBeVisible();
  await screen.getByRole("button", { name: "Fold the brief" }).click();
  await expect.element(screen.getByText("Do not change prices")).not.toBeVisible();
  await expect.element(screen.getByText("The total is right with a coupon.")).toBeVisible();
});

it("starts folded on a phone, and opens by a tap or when search selects a match in it", async () => {
  await page.viewport(390, 844);
  await using screen = await render(card(358));
  const limits = screen.getByText("Do not change prices");
  await expect.element(limits).not.toBeVisible();
  const button = screen.getByRole("button", { name: "Show the whole brief" });
  expect(button.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  await button.click();
  await expect.element(limits).toBeVisible();
  await screen.getByRole("button", { name: "Fold the brief" }).click();
  limits.element().closest("[hidden]")!.dispatchEvent(new Event("beforematch"));
  await expect.element(limits).toBeVisible();
  expect(screen.container.scrollWidth).toBeLessThanOrEqual(390);
});
