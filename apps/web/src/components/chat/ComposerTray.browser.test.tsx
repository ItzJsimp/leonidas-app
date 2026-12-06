import "~/index.css";

import { describe, expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { ComposerBanner } from "./ComposerBanner";
import { ComposerBannerStack, type ComposerBannerStackItem } from "./ComposerBannerStack";
import { ComposerSurface } from "./ComposerSurface";

const notice = (id: string, title: string, variant: ComposerBannerStackItem["variant"]) =>
  ({ id, variant, icon: null, title, description: "Resets at 7:40 PM." }) as const;

const trayWith = async (items: ReadonlyArray<ComposerBannerStackItem>, activity = true) => {
  const screen = await render(
    <ComposerSurface.Shell>
      <ComposerBanner.Tray>
        <ComposerBannerStack
          items={[
            ...items,
            ...(activity
              ? [
                  {
                    id: "run",
                    variant: "default",
                    priority: "activity",
                    content: "Still running Start-AgentTask.ps1",
                  } as const,
                ]
              : []),
          ]}
          attachedAbove={
            <ComposerBanner.Attachment>
              <ComposerBanner.Root>Waiting messages</ComposerBanner.Root>
            </ComposerBanner.Attachment>
          }
        />
      </ComposerBanner.Tray>
    </ComposerSurface.Shell>,
  );
  const tray = screen.container.querySelector<HTMLElement>('[data-slot="composer-banner-tray"]')!;
  const rows = [...tray.querySelectorAll<HTMLElement>('[data-slot="composer-banner"]')];
  return { screen, tray, rows };
};

describe("Composer tray", () => {
  it("draws one surface with round top corners and no per-row surface", async () => {
    const { screen, tray } = await trayWith([
      notice("usage", "Claude usage at 92%", "warning"),
      notice("offline", "Laptop is offline", "error"),
    ]);
    await using _screen = screen;
    const radius = getComputedStyle(tray, "::before");
    expect(radius.borderTopLeftRadius).toBe("16px");
    expect(radius.borderTopRightRadius).toBe("16px");
    expect(tray.querySelectorAll('[data-composer-banner-surface="attached"]')).toHaveLength(0);
    expect(screen.container.querySelectorAll('[data-slot="composer-banner-tray"]')).toHaveLength(1);
  });

  it("stacks every row without overlap and keeps each inside the tray", async () => {
    const { screen, tray, rows } = await trayWith([
      notice("usage", "Claude usage at 92%", "warning"),
      notice("offline", "Laptop is offline", "error"),
    ]);
    await using _screen = screen;
    const box = tray.getBoundingClientRect();
    expect(rows.length).toBeGreaterThanOrEqual(3);
    rows.forEach((row, index) => {
      const rect = row.getBoundingClientRect();
      expect(rect.height).toBeGreaterThan(0);
      expect(rect.left).toBeGreaterThanOrEqual(box.left - 0.5);
      expect(rect.right).toBeLessThanOrEqual(box.right + 0.5);
      const next = rows[index + 1]?.getBoundingClientRect();
      if (next) expect(rect.bottom).toBeLessThanOrEqual(next.top + 0.5);
    });
    const last = rows.at(-1)!.getBoundingClientRect();
    expect(last.bottom).toBeLessThanOrEqual(box.bottom + 0.5);
  });

  it("folds notices past three rows into one More row", async () => {
    const { screen, tray } = await trayWith([
      notice("a", "Claude usage at 92%", "warning"),
      notice("b", "Laptop is offline", "error"),
      notice("c", "53 turns in this thread", "info"),
      notice("d", "Branch changed", "info"),
    ]);
    await using _screen = screen;
    expect(tray.textContent).toContain("2 more");
    expect(tray.textContent).not.toContain("Branch changed");
    expect(tray.textContent).toContain("Still running");
  });
});
