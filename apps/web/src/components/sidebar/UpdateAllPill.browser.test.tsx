import { describe, expect, it, vi } from "vite-plus/test";

import { act, render } from "../../../test/render";

const state = vi.hoisted(() => ({
  hasUpdates: false,
  run: vi.fn(async (_steps: object) => {}),
}));

vi.mock("./useUpdateEverything", () => ({
  useUpdateEverything: () => ({
    hasUpdates: state.hasUpdates,
    summary: "Update 1 computer",
    lines: ["Laptop: the Leonidas server"],
    restarts: [],
    skipped: [],
    run: state.run,
  }),
}));

import { UpdateAllPill } from "./UpdateAllPill";

const button = (name: string) =>
  [...document.querySelectorAll("button")].find((node) => node.textContent?.trim() === name);

describe("UpdateAllPill", () => {
  it("shows nothing when everything is up to date", async () => {
    state.hasUpdates = false;
    await render(<UpdateAllPill />);
    expect(button("Update all")).toBeUndefined();
  });

  it("asks first, then updates", async () => {
    state.hasUpdates = true;
    await render(<UpdateAllPill />);
    await act(async () => button("Update all")!.click());
    expect(document.body.textContent).toContain("Laptop: the Leonidas server");
    expect(state.run).not.toHaveBeenCalled();

    const confirm = [...document.querySelectorAll('[role="alertdialog"] button')].at(-1);
    await act(async () => (confirm as HTMLButtonElement).click());
    // A browser has no desktop app to install, so no local step is passed.
    expect(state.run).toHaveBeenCalledExactlyOnceWith({});
  });
});
