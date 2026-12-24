import type { ReactNode } from "react";
import { describe, expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { RightPanelSheet } from "./RightPanelSheet";

const open = (children: ReactNode) =>
  render(
    <RightPanelSheet animationDurationMs={0} open onClose={() => {}}>
      {children}
    </RightPanelSheet>,
    { router: false },
  );

describe("RightPanelSheet focus", () => {
  it("does not land on the first tab's close button", async () => {
    await using _screen = await open(<button type="button">Close Activity</button>);
    const popup = document.querySelector('[data-slot="sheet-popup"]');
    await expect.poll(() => document.activeElement).toBe(popup);
  });

  it("gives the surface launcher its arrow keys", async () => {
    await using _screen = await open(
      <>
        <button type="button">Add</button>
        <div tabIndex={0} data-surface-launcher-keys="BT" />
      </>,
    );
    await expect
      .poll(() => document.activeElement?.hasAttribute("data-surface-launcher-keys"))
      .toBe(true);
  });
});
