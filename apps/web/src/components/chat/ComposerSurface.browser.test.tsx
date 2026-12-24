import "~/index.css";

import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { ComposerBanner } from "./ComposerBanner";
import { ComposerSurface } from "./ComposerSurface";

it("masks the toolbar overlap and reveals its surface one pixel before the input edge", async () => {
  await using screen = await render(
    <ComposerSurface.Shell contextStrip>
      <ComposerSurface.Host>Message</ComposerSurface.Host>
      <ComposerSurface.ContextStrip>Workspace</ComposerSurface.ContextStrip>
    </ComposerSurface.Shell>,
  );

  const strip = screen.container.querySelector('[data-slot="composer-context-strip"]')!;
  const mask = getComputedStyle(strip, "::before").maskImage;
  expect(mask).toContain("rgba(0, 0, 0, 0) 15px, rgb(0, 0, 0) 15px");
});

it("shows one strip of snow on the message box and none on the rows above it", async () => {
  document.documentElement.dataset.themeId = "snowfall";
  try {
    await using screen = await render(
      <ComposerSurface.Shell>
        <ComposerSurface.Host>
          <ComposerBanner.Tray>
            <ComposerBanner.Attachment>
              <ComposerBanner.Root>A waiting message</ComposerBanner.Root>
            </ComposerBanner.Attachment>
          </ComposerBanner.Tray>
          <ComposerSurface.Main>Message</ComposerSurface.Main>
        </ComposerSurface.Host>
      </ComposerSurface.Shell>,
    );

    const snowy = [...screen.container.querySelectorAll("*")].filter((element) =>
      getComputedStyle(element, "::before").borderImageSource.includes("/snow/"),
    );
    expect(snowy).toHaveLength(1);
    expect(snowy[0]!.closest('[data-chat-composer-main-surface="true"]')).not.toBeNull();
  } finally {
    delete document.documentElement.dataset.themeId;
  }
});
