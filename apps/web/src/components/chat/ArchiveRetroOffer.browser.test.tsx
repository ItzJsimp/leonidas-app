import "~/index.css";

import { page } from "vite-plus/test/browser";
import { expect, it } from "vite-plus/test";

import { askArchiveRetro } from "~/lib/archiveRetroOffer";
import { render } from "../../../test/render";
import { ArchiveRetroOffer } from "./ArchiveRetroOffer";

it("cancels the archive from the close button", async () => {
  await using _screen = await render(<ArchiveRetroOffer />);
  const answer = askArchiveRetro();
  await page.getByRole("button", { name: "Close" }).click();
  await expect(answer).resolves.toBe("cancel");
});
