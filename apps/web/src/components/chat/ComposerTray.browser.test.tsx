import "~/index.css";

import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { ComposerBanner } from "./ComposerBanner";
import { Button } from "../ui/button";
import { ComposerBannerStack, type ComposerBannerStackItem } from "./ComposerBannerStack";
import { ComposerTrayTakeover } from "./ComposerTrayTakeover";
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

const note = (id: string, title: string): ComposerBannerStackItem => ({
  id,
  variant: "info",
  priority: "note",
  icon: null,
  title,
  actions: (
    <Button size="xs" variant="ghost">
      Start fresh
    </Button>
  ),
});

describe("Composer tray notes, actions and takeover", () => {
  it("folds notes into one Notes chip and shows them in its menu", async () => {
    const { screen, tray } = await trayWith([
      notice("usage", "Claude usage at 92%", "warning"),
      note("turns", "53 turns in this thread"),
      note("branch", "Branch changed"),
    ]);
    await using _screen = screen;
    expect(tray.textContent).not.toContain("53 turns in this thread");
    const chip = tray.querySelector<HTMLElement>('[aria-label="Notes: 2. Open notes."]')!;
    expect(chip.textContent).toContain("Notes");
    chip.click();
    await expect.element(page.getByText("53 turns in this thread")).toBeVisible();
    await expect.element(page.getByText("Branch changed")).toBeVisible();
  });

  it("draws row actions as outline buttons", async () => {
    const { screen, tray } = await trayWith([
      {
        ...notice("usage", "Claude usage at 92%", "warning"),
        actions: (
          <Button size="xs" variant="ghost">
            Switch account
          </Button>
        ),
      },
    ]);
    await using _screen = screen;
    const button = [...tray.querySelectorAll<HTMLElement>("button")].find(
      (element) => element.textContent === "Switch account",
    )!;
    const style = getComputedStyle(button);
    expect(style.borderTopWidth).not.toBe("0px");
    expect(style.borderTopColor).not.toBe("rgba(0, 0, 0, 0)");
  });

  it("says how many rows wait behind an approval and toggles them", async () => {
    const onToggle = vi.fn();
    const screen = await render(
      <ComposerSurface.Shell>
        <ComposerBanner.Tray>
          <ComposerTrayTakeover hiddenCount={4} open={false} onToggle={onToggle} />
        </ComposerBanner.Tray>
      </ComposerSurface.Shell>,
    );
    await using _screen = screen;
    expect(screen.container.textContent).toContain("Waiting for you");
    const button = screen.container.querySelector<HTMLElement>("button")!;
    expect(button.textContent).toContain("4 waiting");
    button.click();
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it.each([1280, 1024, 390])("keeps every row inside the tray at %i px wide", async (width) => {
    const container = document.createElement("div");
    container.style.width = `${width}px`;
    document.body.append(container);
    const screen = await render(
      <ComposerSurface.Shell>
        <ComposerBanner.Tray>
          <ComposerBannerStack
            headerChips={<span>Saved drafts 2</span>}
            items={[
              notice("usage", "Claude usage at 92% and climbing for this account", "warning"),
              notice("offline", "Laptop is offline and cannot run this chat", "error"),
              note("turns", "53 turns in this thread"),
              {
                id: "run",
                variant: "default",
                priority: "activity",
                content: "Still running Start-AgentTask.ps1",
              },
            ]}
          />
        </ComposerBanner.Tray>
      </ComposerSurface.Shell>,
      { container },
    );
    await using _screen = screen;
    const tray = screen.container.querySelector<HTMLElement>('[data-slot="composer-banner-tray"]')!;
    const box = tray.getBoundingClientRect();
    expect(box.width).toBeLessThanOrEqual(width);
    const rows = [...tray.querySelectorAll<HTMLElement>('[data-slot="composer-banner"]')];
    rows.forEach((row, index) => {
      const rect = row.getBoundingClientRect();
      expect(rect.right).toBeLessThanOrEqual(box.right + 0.5);
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
      const next = rows[index + 1]?.getBoundingClientRect();
      if (next) expect(rect.bottom).toBeLessThanOrEqual(next.top + 0.5);
    });
  });
});
