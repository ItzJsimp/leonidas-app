// End to end: a user with no AIOS makes a project, and its chat opens with their text. See test/e2e.
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { openProjects } from "../../../test/e2e/projectChat";
import "../../index.css";

const wait = { timeout: 20_000 };
const GOAL = "An online shop for my handmade candles";

it("opens a new project's chat with the text of the New project window", async () => {
  await page.viewport(1440, 900);
  await using app = await openProjects();
  const projects = page.getByRole("region", { name: "Projects", exact: true });
  await projects.getByRole("button", { name: "New project" }).click(wait);
  const goal = page.getByRole("textbox", { name: "What do you want to make?" });
  await expect.element(goal, wait).toBeVisible();
  await userEvent.fill(goal, GOAL);
  // The other two ways go straight to their own step of the palette.
  const palette = page.getByTestId("command-palette");
  await page.getByRole("button", { name: "Use a Git link" }).click(wait);
  await expect
    .element(palette.getByPlaceholder("Enter a Git clone URL or paste an Invite link"), wait)
    .toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(palette, wait).not.toBeInTheDocument();
  await projects.getByRole("button", { name: "New project" }).click(wait);
  await userEvent.fill(goal, GOAL);
  await page.screenshot({ path: "../../../.vitest/new-project/app.png", scale: "device" });
  await page.getByRole("button", { name: "Create project" }).click(wait);
  await expect.poll(() => app.router.state.location.pathname, wait).not.toBe("/projects");
  await expect.element(page.getByText(GOAL), wait).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: /^Online shop/ }).first(), wait)
    .toBeVisible();
  await page.screenshot({ path: "../../../.vitest/new-project/created.png", scale: "device" });
}, 100_000);
