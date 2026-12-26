import { expect, it, vi } from "vite-plus/test";

import "~/index.css";

import { render } from "../../../test/render";
import { ComposerOptionsButton } from "./ComposerOptionsButton";

it("warns about full access only while the row is closed", async () => {
  const onOpenChange = vi.fn();
  const button = (open: boolean, fullAccess: boolean) => (
    <ComposerOptionsButton open={open} fullAccess={fullAccess} onOpenChange={onOpenChange} />
  );
  await using screen = await render(button(false, true));
  const warning = screen.getByRole("button", { name: "Chat options, full access is on" });
  await expect.element(warning).toHaveAttribute("aria-expanded", "false");
  await expect.element(warning).toHaveClass("text-warning-foreground");
  await warning.click();
  expect(onOpenChange).toHaveBeenLastCalledWith(true);

  await screen.rerender(button(true, true));
  const plain = screen.getByRole("button", { name: "Chat options", exact: true });
  await expect.element(plain).toHaveAttribute("aria-expanded", "true");
  await expect.element(plain).not.toHaveClass("text-warning-foreground");
  await plain.click();
  expect(onOpenChange).toHaveBeenLastCalledWith(false);

  await screen.rerender(button(false, false));
  await expect.element(plain).not.toHaveClass("text-warning-foreground");
});
