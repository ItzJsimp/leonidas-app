import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "../../index.css";
import { render } from "../../../test/render";
import { useUpdatePreferencesStore } from "../../state/desktopUpdate";
import { UpdateDetailsDialogHost } from "./UpdateDetailsDialog";
import type { ReleaseHistoryEntry } from "./releaseHistory";
import { UpdatedNoticeBar } from "./UpdatedNoticeBar";

vi.mock(import("../../branding"), async (original) => ({
  ...(await original()),
  APP_VERSION: "0.2.0",
}));

vi.mock(import("../../state/desktopUpdate"), async (original) => ({
  ...(await original()),
  useDesktopUpdateState: () => null,
}));

const entry = (version: string, notes: string[]): ReleaseHistoryEntry => ({
  version,
  publishedAt: "2026-12-01T00:00:00Z",
  notes,
  url: `https://example.test/releases/v${version}`,
  article: { hasIntroduction: false, summary: "" } as ReleaseHistoryEntry["article"],
  meta: { notableSince: "0.1.0" },
});

vi.mock(import("./releaseHistory"), async (original) => ({
  ...(await original()),
  fetchReleaseEntry: async (version: string) => entry(version, ["Fixed a crash."]),
  fetchReleaseHistory: async () => ({
    entries: [entry("0.2.0", ["Fixed a crash."]), entry("0.1.0", ["Added a pill."])],
    hasMore: false,
  }),
}));

describe("What's new from the update notice bar", () => {
  it("opens the What's new dialog when the link is clicked", async () => {
    useUpdatePreferencesStore.setState({ updateNotice: "all", lastRunVersion: "0.1.0" });

    await using screen = await render(
      <>
        <UpdatedNoticeBar />
        <UpdateDetailsDialogHost />
      </>,
    );

    await expect.element(screen.getByRole("button", { name: "What's new" })).toBeVisible();
    // Electron drag rectangles ignore z-index, so the bar must opt out of the titlebar drag region.
    const bar = screen.getByRole("status").element() as HTMLElement;
    expect(getComputedStyle(bar).getPropertyValue("-webkit-app-region")).toBe("no-drag");
    await page.getByRole("button", { name: "What's new" }).click();

    await expect
      .element(page.getByRole("heading", { name: "What's new in Leonidas" }))
      .toBeVisible();
  });
});
