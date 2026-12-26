import "~/index.css";
import { expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../test/render";
import { requestConfirmDialog } from "../confirmDialog";
import { ConfirmDialogHost } from "./ConfirmDialogHost";

it("names the action on the button", async () => {
  await using _screen = await render(<ConfirmDialogHost />);
  const answer = requestConfirmDialog('Delete chat "Plan"?', {
    variant: "destructive",
    confirmLabel: "Delete chat",
  });
  await expect.element(page.getByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
  await page.getByRole("button", { name: "Delete chat" }).click();
  await expect(answer).resolves.toBe(true);
});
