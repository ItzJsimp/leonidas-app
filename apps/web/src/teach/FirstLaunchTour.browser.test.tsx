import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

const app = vi.hoisted(() => ({ navigate: vi.fn(), usage: vi.fn(), pathname: "/command-center" }));
vi.mock(import("@tanstack/react-router"), async (importOriginal) => ({
  ...(await importOriginal()),
  useLocation: ((options: { select: (location: { pathname: string }) => unknown }) =>
    options.select({ pathname: app.pathname })) as never,
  useNavigate: (() => app.navigate) as never,
}));
vi.mock(import("~/lib/usageAnalytics/sendUsageEvent"), () => ({ sendUsageEvent: app.usage }));
vi.mock(import("./useTeachStatusSync"), () => ({ useTeachStatusSync: () => {} }));
vi.mock(import("./useAiName"), () => ({ useAiName: () => "Atlas" }));
vi.mock(import("~/components/twoState/useRailItems"), async () => {
  const { railItems } = await import("~/components/twoState/railItems");
  const lists = railItems({ business: false, builder: false, scribe: true });
  return { useRailItems: () => ({ ...lists, pinnable: [], togglePin: () => {} }) as never };
});

import { railItems } from "~/components/twoState/railItems";
import { SETUP_STATE_STORAGE_KEY } from "~/onboarding/setupState.logic";

import { render } from "../../test/render";
import { FirstLaunchTour } from "./FirstLaunchTour";
import { useTeachStatusStore } from "./teachStatus";
import { useTourStore } from "./tourStore";

const tabs = railItems({ business: false, builder: false, scribe: true }).main;

function Rail() {
  return (
    <nav>
      {tabs.map((tab) => (
        <a key={tab.id} href="#rail" data-rail-item={tab.id}>
          {tab.label}
        </a>
      ))}
    </nav>
  );
}
const Screen = () => (
  <>
    <Rail />
    <FirstLaunchTour />
  </>
);

const card = () => document.querySelector("[data-slot=spotlight]");
const title = () => document.querySelector("[data-slot=spotlight] h2, [data-slot=spotlight] [id]");
const setup = (extra: object) =>
  localStorage.setItem(
    SETUP_STATE_STORAGE_KEY,
    JSON.stringify({
      done: [],
      questionsAnswered: 0,
      coder: null,
      tourSeen: false,
      startedAt: "2026-12-17T00:00:00Z",
      memoryPreview: [],
      firstTask: null,
      ...extra,
    }),
  );
const reset = async (status: "idle" | "armed") => {
  localStorage.clear();
  app.navigate.mockClear();
  app.usage.mockClear();
  useTourStore.setState({ status, running: false });
  useTeachStatusStore.setState({ ready: true });
};
/** What an app restart does: memory is gone, the saved flag stays. */
const restart = async () => {
  useTourStore.setState({ running: false });
  await useTourStore.persist.rehydrate();
};
const settle = () => new Promise((done) => setTimeout(done, 150));

describe("first-launch tour", () => {
  it("shows once right after setup and never after an app restart", async () => {
    await reset("idle");
    setup({});
    useTourStore.getState().arm();
    {
      await using _first = await render(<Screen />);
      await vi.waitFor(() => expect(card()).not.toBeNull());
      expect(document.body.textContent).toContain("Leonidas Chat");
      await page.getByRole("button", { name: "Skip" }).click();
      await vi.waitFor(() => expect(card()).toBeNull());
    }
    await restart();
    expect(useTourStore.getState().status).toBe("done");
    await using _second = await render(<Screen />);
    await settle();
    expect(card()).toBeNull();
  });

  it("does not show again after a restart in the middle of the tour", async () => {
    await reset("idle");
    setup({});
    useTourStore.getState().arm();
    {
      await using _first = await render(<Screen />);
      await vi.waitFor(() => expect(card()).not.toBeNull());
    }
    await restart();
    expect(useTourStore.getState().status).toBe("done");
    await using _second = await render(<Screen />);
    await settle();
    expect(card()).toBeNull();
  });

  it("does not start before the saved record is loaded, so a finished user sees no flash", async () => {
    await reset("armed");
    setup({});
    useTeachStatusStore.setState({ ready: false });
    await using _screen = await render(<Screen />);
    await settle();
    expect(card()).toBeNull();
    // The record loads and says the tour is done: still nothing.
    useTourStore.setState({ status: "done" });
    useTeachStatusStore.setState({ ready: true });
    await settle();
    expect(card()).toBeNull();
  });

  it("does not start while setup is still on screen", async () => {
    await reset("armed");
    setup({});
    app.pathname = "/welcome";
    await using _screen = await render(<Screen />);
    await settle();
    app.pathname = "/command-center";
    expect(card()).toBeNull();
  });

  it("ends on Automations with Skip, Esc and the last button, and counts each", async () => {
    for (const how of ["skip", "esc", "last"] as const) {
      await reset("armed");
      setup({});
      await using _screen = await render(<Screen />);
      await vi.waitFor(() => expect(card()).not.toBeNull());
      if (how === "skip") await page.getByRole("button", { name: "Skip" }).click();
      else if (how === "esc") await userEvent.keyboard("{Escape}");
      else {
        for (let step = 1; step < tabs.length; step++) {
          await page.getByRole("button", { name: "Next" }).click();
        }
        // The Automations tab is the last stop, so the quiet Skip is gone from nothing.
        await expect.element(page.getByRole("heading", { name: "Automations" })).toBeVisible();
        await page.getByRole("button", { name: "Pick your first job" }).click();
      }
      await vi.waitFor(() => expect(card()).toBeNull());
      expect(app.navigate).toHaveBeenCalledWith({ to: "/automations" });
      expect(app.usage).toHaveBeenCalledWith(
        how === "last" ? "tour_finished" : "tour_skipped",
        expect.objectContaining({ stops_seen: expect.any(Number) }),
      );
    }
  });

  it("keeps the light on while it glides to the next tab", async () => {
    await reset("armed");
    setup({});
    await using _screen = await render(<Screen />);
    const light = () => document.querySelector<HTMLElement>("[data-slot=spotlight] > button");
    await vi.waitFor(() => expect(light()).not.toBeNull());
    await Promise.all(document.getAnimations().map((animation) => animation.finished));
    const start = light()!.style.translate;
    (page.getByRole("button", { name: "Next" }).element() as HTMLElement).click();
    const moving = new Set<string>();
    for (let frame = 0; frame < 8; frame++) {
      await new Promise(requestAnimationFrame);
      expect(light()).not.toBeNull();
      for (const animation of light()!.getAnimations()) {
        moving.add((animation as CSSTransition).transitionProperty);
      }
    }
    expect(light()!.style.translate).not.toBe(start);
    expect([...moving]).toEqual(["translate"]);
  });

  it("has a Next button, a quiet Skip and the AI name, and follows the rail", async () => {
    await reset("armed");
    setup({});
    await using _screen = await render(<Screen />);
    await vi.waitFor(() => expect(card()).not.toBeNull());
    expect(document.body.textContent).toContain("Talk with Atlas");
    expect(title()).not.toBeNull();
    const next = page.getByRole("button", { name: "Next" }).element() as HTMLElement;
    expect(next.getBoundingClientRect().width).toBeGreaterThan(200);
    const skip = page.getByRole("button", { name: "Skip" }).element() as HTMLElement;
    expect(skip.getBoundingClientRect().right).toBeGreaterThan(
      next.getBoundingClientRect().right - 20,
    );
    expect(skip.getBoundingClientRect().top).toBeGreaterThan(next.getBoundingClientRect().bottom);
    // One progress segment per tab on the rail.
    expect(document.querySelectorAll("[role=img] > i")).toHaveLength(tabs.length);
  });
});
