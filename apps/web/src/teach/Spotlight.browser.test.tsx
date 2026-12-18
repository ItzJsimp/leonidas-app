import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "~/index.css";

vi.mock(import("./useAiName"), () => ({ useAiName: () => null }));

import { newGuidanceProfile } from "~/onboarding/guidance.logic";

import { render } from "../../test/render";
import { guideFor } from "./guides";
import { NewDot, Spotlight } from "./Spotlight";
import { useSpotlightStore } from "./spotlightStore";

const news = guideFor("automations")!.news!;
const onTry = vi.fn();

function Page() {
  return (
    <>
      <NewDot featureId="automations" />
      <button type="button" data-target="">
        Ready-made
      </button>
      <Spotlight featureId="automations" target="[data-target]" news={news} onTry={onTry} />
    </>
  );
}

const card = () => document.querySelector("[data-slot=spotlight]");
const dot = () => document.querySelector("[data-slot=new-dot]");

describe("Spotlight", () => {
  /** A user who set the app up 6 months ago: age never hides a new feature. */
  const freshUser = () => {
    localStorage.clear();
    useSpotlightStore.setState({ features: {} });
    onTry.mockClear();
    localStorage.setItem(
      "leonidas:guidance:old",
      JSON.stringify(newGuidanceProfile("new", new Date(Date.now() - 183 * 86_400_000))),
    );
  };

  it("dims once, keeps a dot after Later, and never dims again", async () => {
    freshUser();
    {
      await using _first = await render(<Page />);
      await vi.waitFor(() => expect(card()).not.toBeNull());
      await page.getByRole("button", { name: "Later" }).click();
      await vi.waitFor(() => expect(card()).toBeNull());
      expect(dot()).not.toBeNull();
    }
    await using _again = await render(<Page />);
    await new Promise((done) => setTimeout(done, 100));
    expect(card()).toBeNull();
    expect(dot()).not.toBeNull();
    expect(onTry).not.toHaveBeenCalled();
  });

  it("runs the feature on Try it now and removes the dot", async () => {
    freshUser();
    await using _screen = await render(<Page />);
    await page.getByRole("button", { name: "Try it now" }).click();
    await vi.waitFor(() => expect(card()).toBeNull());
    expect(onTry).toHaveBeenCalledOnce();
    expect(dot()).toBeNull();
    expect(useSpotlightStore.getState().features.automations).toBe("tried");
  });
});
