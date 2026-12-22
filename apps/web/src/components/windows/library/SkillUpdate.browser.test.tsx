import "~/index.css";

import { page, userEvent } from "vite-plus/test/browser";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../../test/render";
import { SkillUpdateBanner } from "./SkillUpdateBanner";

const MINE = [
  "## When it loads",
  "You say grill me or stress-test this plan.",
  "",
  "## Steps",
  "1. Ask",
].join("\n");
const CORE = [
  "## When it loads",
  "You say grill me, grill with docs or stress-test this plan.",
  "",
  "## Steps",
  "1. Ask",
  "2. Keep the glossary current",
].join("\n");

function banner(handlers: { takeNew?: () => void; keepMine?: () => void } = {}) {
  return (
    <div className="max-w-xl bg-background p-4 text-foreground">
      <SkillUpdateBanner
        kind="update"
        mine={MINE}
        core={CORE}
        busy={false}
        onTakeNew={handlers.takeNew ?? vi.fn()}
        onKeepMine={handlers.keepMine ?? vi.fn()}
      />
    </div>
  );
}

it("shows the changed lines and counts, and the two choices", async () => {
  await page.viewport(390, 700);
  await using _screen = await render(banner());
  await expect.element(page.getByText("Update available")).toBeVisible();
  await expect.element(page.getByText("+2 −1")).toBeVisible();
  await expect
    .element(page.getByText("- You say grill me or stress-test this plan."))
    .toBeVisible();
  await expect.element(page.getByText("+ 2. Keep the glossary current")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Take new" })).toBeVisible();
  await page.viewport(728, 700);
});

it("calls Take new and Keep mine once each", async () => {
  const takeNew = vi.fn();
  const keepMine = vi.fn();
  await using _screen = await render(banner({ takeNew, keepMine }));
  await userEvent.click(page.getByRole("button", { name: "Take new" }));
  await userEvent.click(page.getByRole("button", { name: "Keep mine" }));
  expect([takeNew.mock.calls.length, keepMine.mock.calls.length]).toEqual([1, 1]);
});
