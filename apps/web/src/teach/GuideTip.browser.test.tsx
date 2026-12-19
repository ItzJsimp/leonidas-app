import { describe, expect, it, vi } from "vite-plus/test";

import "~/index.css";

const ai = vi.hoisted(() => ({ name: null as string | null }));
vi.mock(import("./useAiName"), () => ({ useAiName: () => ai.name }));

import { render } from "../../test/render";
import { Tip } from "../components/twoState/Tip";
import { GuideTip } from "./GuideTip";

const popupText = () => document.querySelector("[data-slot=tooltip-popup]")?.textContent ?? "";
const card = () => document.querySelector("[data-slot=guide-card]");

describe("GuideTip", () => {
  it("shows the short line, then the full card 1 second later", async () => {
    ai.name = null;
    await using screen = await render(
      <GuideTip guideId="automations">
        <button type="button">Automations</button>
      </GuideTip>,
    );
    await screen.getByRole("button").hover();
    await vi.waitFor(() => expect(popupText()).toContain("Jobs Leonidas does by itself"));
    expect(card()).toBeNull();
    await vi.waitFor(() => expect(card()).not.toBeNull(), { timeout: 3000 });
    expect(card()?.textContent).toContain("Pro move.");
    const image = card()?.querySelector("img");
    expect(image?.getAttribute("src")).toBe("/guides/automations.webp");
    expect(image?.getAttribute("width")).toBe("640");
    expect(image?.getAttribute("height")).toBe("400");
  });

  it("keeps the old drawing for a guide with no picture file", async () => {
    ai.name = null;
    await using screen = await render(
      <GuideTip guideId="trading-dashboard">
        <button type="button">Dashboard</button>
      </GuideTip>,
    );
    await screen.getByRole("button").hover();
    await vi.waitFor(() => expect(card()?.textContent).toContain("Net return over time"), {
      timeout: 5000,
    });
    expect(card()?.querySelector("img")).toBeNull();
  });

  it("opens the full card for keyboard focus too, with the AI name", async () => {
    ai.name = "Atlas";
    await using screen = await render(
      <GuideTip guideId="group-brain">
        <button type="button">Brain</button>
      </GuideTip>,
    );
    screen.getByRole("button").element().focus();
    await vi.waitFor(() => expect(card()).not.toBeNull(), { timeout: 3000 });
    expect(card()?.textContent).toContain("Atlas's Brain");
    expect(card()?.textContent).toContain("AIOS means AI operating system");
  });

  it("keeps a small button on its short line", async () => {
    await using screen = await render(
      <Tip text="Copy the link">
        <button type="button">Copy</button>
      </Tip>,
    );
    await screen.getByRole("button").hover();
    await vi.waitFor(() => expect(popupText()).toBe("Copy the link"));
    await new Promise((done) => setTimeout(done, 1500));
    expect(popupText()).toBe("Copy the link");
    expect(card()).toBeNull();
  });
});
