import type { DesktopUpdateState } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "../../index.css";
import { render } from "../../../test/render";
import { LocalUpdatedBar, useLocalUpdatedStore } from "./LocalUpdatedBar";
import { UpdateDetailsDialogHost } from "./UpdateDetailsDialog";

const test = vi.hoisted(() => ({ state: null as unknown }));
vi.mock(import("../../state/desktopUpdate"), async (original) => ({
  ...(await original()),
  useDesktopUpdateState: () => test.state as DesktopUpdateState | null,
}));

vi.mock(import("./releaseHistory"), async (original) => ({
  ...(await original()),
  fetchReleaseHistory: async () => ({ entries: [], hasMore: false }),
}));

type Note = readonly [id: string, note: string, isNew?: boolean];
/** What the desktop app reports after a load. `readySha` is a build that still waits. */
const load = (notes: ReadonlyArray<Note>, readySha?: string) => {
  test.state = {
    currentVersion: "0.2.0",
    ...(readySha === undefined ? {} : { localUpdateSha: readySha }),
    localBuild: {
      state: readySha === undefined ? "idle" : "ready",
      message: "",
      applies: "reload",
      notes: notes.map(([id, note, isNew = false]) => ({ id, note, isNew })),
      changes: [],
    },
  };
  return render(
    <>
      <LocalUpdatedBar />
      <UpdateDetailsDialogHost />
    </>,
  );
};
const reset = () => useLocalUpdatedStore.setState(useLocalUpdatedStore.getInitialState(), true);
const bar = () => page.getByRole("status").filter({ hasText: "Local build updated" });

describe("LocalUpdatedBar", () => {
  it("says what each applied build changed until the person closes it", async () => {
    reset();
    const old: Note = ["a1", "Fixed a crash when you close a chat."];
    const filter: Note = ["filter:s1", "Added a filter for chats that wait on you."];
    {
      await using _first = await load([old]);
      expect(bar().elements()).toHaveLength(0);
    }
    {
      // Ready, not applied: the button in the rail tells about it, not this bar.
      await using _ready = await load([old, [filter[0], filter[1], true]], "b2");
      expect(bar().elements()).toHaveLength(0);
    }
    {
      await using _applied = await load([old, filter]);
      await expect.element(bar()).toBeVisible();
      await expect.element(bar().getByText(/a filter for chats/)).toBeVisible();
      expect(
        bar()
          .getByText(/a crash when/)
          .elements(),
      ).toHaveLength(0);
    }
    // A second build applied while nobody looked. The filter landed on main under a new id.
    await using _later = await load([
      old,
      ["c3", filter[1]],
      ["speed:s1", "Improved the speed of the file list."],
    ]);
    await expect.element(bar().getByText(/speed of the file list/)).toBeVisible();
    expect(useLocalUpdatedStore.getState().unread).toEqual([
      "Improved the speed of the file list.",
      filter[1],
    ]);
    await bar().getByRole("button", { name: "Dismiss" }).click();
    expect(bar().elements()).toHaveLength(0);
  });

  it("does not come back after a reload once closed", async () => {
    reset();
    const notes: ReadonlyArray<Note> = [["a1", "Fixed one."]];
    {
      await using _first = await load([]);
    }
    {
      await using _applied = await load(notes);
      await bar().getByRole("button", { name: "Dismiss" }).click();
    }
    await using _again = await load(notes);
    expect(bar().elements()).toHaveLength(0);
  });

  it("explains a refresh that changed nothing visible", async () => {
    reset();
    {
      await using _ready = await load([], "b2");
    }
    await using _applied = await load([]);
    await expect.element(bar().getByText("Internal changes only.")).toBeVisible();
  });

  it("looks like the release bar, and What's new lists this update first", async () => {
    reset();
    {
      await using _first = await load([]);
    }
    const long =
      "Changed the example starts to quiet text under the message box, on one row with shorter names.";
    for (const width of [1100, 390]) {
      await page.viewport(width, 844);
      await using _applied = await load([
        ["n1", long],
        ["n2", "Added a close button."],
      ]);
      const box = bar().element().getBoundingClientRect();
      expect(box.height).toBeLessThan(44);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width);
      await page.screenshot({ path: `../../../.vitest/local-updated-${width}.png` });
    }
    await page.viewport(1100, 844);
    await using _open = await load([
      ["n1", long],
      ["n2", "Added a close button."],
    ]);
    await bar().getByRole("button", { name: "What's new" }).click();
    expect(bar().elements()).toHaveLength(0);
    const section = page.getByRole("region", { name: "Local build" });
    await expect.element(section.getByText("In this update")).toBeVisible();
    await expect.element(section.getByText("Added a close button.")).toBeVisible();
    await page.screenshot({ path: "../../../.vitest/local-updated-window.png" });
  });

  it("leaves a new release to the release bar", async () => {
    reset();
    {
      await using _ready = await load([], "b2");
    }
    useLocalUpdatedStore.setState({ version: "0.1.0" });
    await using _released = await load([]);
    expect(bar().elements()).toHaveLength(0);
  });
});
