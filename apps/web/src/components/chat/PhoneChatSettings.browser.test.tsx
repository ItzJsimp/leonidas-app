import { expect, it, vi } from "vite-plus/test";

import "~/index.css";

import { render } from "../../../test/render";
import { PhoneChatSettings } from "./PhoneChatSettings";

it("opens from the model name and hands off once", async () => {
  const onOpenChange = vi.fn();
  const onHandoff = vi.fn();
  const sheet = (open: boolean) => (
    <PhoneChatSettings
      model="Opus"
      effort="Medium"
      open={open}
      onOpenChange={onOpenChange}
      onHandoff={onHandoff}
      handoffDisabled={false}
      controls={<span>Permission</span>}
      workspace={<span>Branch</span>}
    />
  );
  await using screen = await render(sheet(false));
  await screen.getByRole("button", { name: "Chat settings: Opus, Medium" }).click();
  expect(onOpenChange).toHaveBeenCalledWith(true);
  await screen.rerender(sheet(true));
  await expect.element(screen.getByText("Branch")).toBeVisible();
  await screen.getByRole("button", { name: "Handoff" }).click();
  expect(onHandoff).toHaveBeenCalledOnce();
});
