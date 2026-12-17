import { describe, expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { MailBody } from "./MailBody";

const REMOTE = '<p>Sale</p><img src="https://cdn.test/hero.png" width="600">';

describe("MailBody pictures", () => {
  it("hides remote pictures behind a bar, and shows them when the reader asks", async () => {
    await using screen = await render(<MailBody html={REMOTE} text="" />, { router: false });
    const frame = () => screen.container.querySelector("iframe")!;
    expect(frame().srcdoc).not.toContain("cdn.test");

    await screen.getByRole("button", { name: "Show pictures" }).click();

    expect(frame().srcdoc).toContain('src="https://cdn.test/hero.png"');
    expect(screen.container.textContent).not.toContain("Pictures are hidden");
  });

  it("keeps the bar inside a 390 px column", async () => {
    const container = document.createElement("div");
    container.style.width = "390px";
    await using screen = await render(<MailBody html={REMOTE} text="" />, {
      container,
      router: false,
    });
    const button = screen.container.querySelector("button")!;
    const bar = button.parentElement!;
    expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth);
  });

  it("shows no bar on mail without remote pictures", async () => {
    await using screen = await render(<MailBody html="<p>Hello</p>" text="" />, {
      router: false,
    });
    expect(screen.container.textContent).not.toContain("Show pictures");
  });
});
