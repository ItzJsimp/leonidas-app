import { describe, expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { MailBody } from "./MailBody";

const REMOTE =
  '<p>Sale</p><img src="https://cdn.test/hero.png" width="600"><img src="https://t.test/open.gif" width="1" height="1">';

describe("MailBody pictures", () => {
  it("loads pictures at once and strips the invisible tracking pixel", async () => {
    await using screen = await render(<MailBody html={REMOTE} text="" />, { router: false });
    const srcdoc = screen.container.querySelector("iframe")!.srcdoc;
    expect(srcdoc).toContain('src="https://cdn.test/hero.png"');
    expect(srcdoc).not.toContain("t.test");
    expect(screen.container.textContent).not.toContain("Show pictures");
  });
});
