import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";

const ai = vi.hoisted(() => ({ name: null as string | null }));
vi.mock(import("./useAiName"), () => ({ useAiName: () => ai.name }));

import { RailSection } from "../components/twoState/AppRail";
import { useTwoStateStore } from "../components/twoState/twoStateStore";
import { render } from "../../test/render";

function Rail({ width }: { readonly width: number }) {
  return (
    <nav
      aria-label="Main"
      className="flex flex-col gap-0.5 border-r border-border bg-card p-2"
      style={{ width }}
    >
      <RailSection group="brain" keep={() => false} items={[]} renderItem={() => null} />
    </nav>
  );
}

describe("Brain heading", () => {
  it.each<[string, string | null, number]>([
    ["no-name", null, 1440],
    ["atlas", "Atlas", 1440],
    ["long-24", "Abcdefghijklmnopqrstuvwx", 1440],
    ["no-name", null, 390],
    ["long-24", "Abcdefghijklmnopqrstuvwx", 390],
  ])("fits the 176 px sidebar (%s, %s px) and opens its card", async (_label, name, wide) => {
    await page.viewport(wide, 700);
    ai.name = name;
    useTwoStateStore.getState().setRailGroup("brain", false);
    await using screen = await render(<Rail width={176} />);
    const heading = screen.getByRole("button").element() as HTMLElement;
    const text = heading.querySelector("span") as HTMLElement;
    expect(text.textContent).toBe(name ? `${name}'s Brain` : "AI Brain");
    expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth);
    expect(heading.getBoundingClientRect().right).toBeLessThanOrEqual(176);
    await screen.getByRole("button").hover();
    await vi.waitFor(
      () => expect(document.querySelector("[data-slot=guide-card]")).not.toBeNull(),
      {
        timeout: 3000,
      },
    );
  });
});
