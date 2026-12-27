import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

const app = vi.hoisted(() => ({
  askFree: vi.fn(async () => {
    throw new Error("no network");
  }),
  askPlan: vi.fn(async () => ({ ok: false, noAi: true, message: "Connect an AI first." }) as const),
  openChat: vi.fn(),
  openSettings: vi.fn(),
  startTour: vi.fn(),
}));
vi.mock(import("./helpActions"), () => ({
  useHelpActions: () => app,
  useHelpLocation: () => ({ pathname: "/automations", onChat: false }),
}));
const projects = vi.hoisted(() => ({ first: false }));
vi.mock("~/components/projectChat/useProjectChat", () => ({
  useProjectsFirst: () => projects.first,
}));
vi.mock(import("./useAiName"), () => ({ useAiName: () => null }));

import { render } from "../../test/render";
import { HelpButton, openHelp } from "./HelpButton";

const text = () => document.querySelector('[role="dialog"]')?.textContent ?? "";

/** The button shows from 728 px. */
async function renderOnDesktop(ui: Parameters<typeof render>[0]) {
  await page.viewport(1280, 800);
  return render(ui);
}

describe("Help button", () => {
  it("shows on a desktop and not on a phone", async () => {
    await using screen = await renderOnDesktop(<HelpButton />);
    const button = screen.container.querySelector<HTMLElement>('[aria-label="Help"]')!;
    await expect.element(button).toBeVisible();
    await page.viewport(390, 844);
    await expect.element(button).not.toBeVisible();
  });

  it("answers a suggested question in under 200 ms with no AI and no network", async () => {
    await using screen = await renderOnDesktop(<HelpButton />);
    await screen.getByRole("button", { name: "Help" }).click();
    const question = screen.getByRole("button", { name: "What should I try first?" });
    await expect.element(question).toBeVisible();
    const start = performance.now();
    (question.element() as HTMLElement).click();
    await vi.waitFor(() => expect(text()).toContain("Start with a morning briefing."), {
      interval: 5,
    });
    const took = performance.now() - start;
    console.log(`Help instant answer: ${took.toFixed(1)} ms`);
    expect(took).toBeLessThan(200);
    expect(app.askFree).not.toHaveBeenCalled();
    expect(app.askPlan).not.toHaveBeenCalled();
  });

  it("offers the AI plan for another question and sends nothing until the click", async () => {
    vi.clearAllMocks();
    await using screen = await renderOnDesktop(<HelpButton />);
    await screen.getByRole("button", { name: "Help" }).click();
    await screen.getByRole("textbox").fill("Why did my job fail?");
    await userEvent.keyboard("{Enter}");
    const offer = screen.getByRole("button", { name: "Use my AI plan for this" });
    await expect.element(offer).toBeVisible();
    expect(app.askPlan).not.toHaveBeenCalled();
    expect(app.askFree).not.toHaveBeenCalled();
    await offer.click();
    expect(app.askPlan).toHaveBeenCalledOnce();
    await screen.getByRole("button", { name: "Set it up" }).click();
    expect(app.openSettings).toHaveBeenCalledWith("/settings/providers");
  });

  it("works from the keyboard: open, ask, Esc, and focus returns to the ?", async () => {
    await using screen = await renderOnDesktop(<HelpButton />);
    const button = screen.getByRole("button", { name: "Help" }).element() as HTMLElement;
    button.focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(screen.getByRole("textbox")).toHaveFocus();
    await userEvent.keyboard("how do i make one{Enter}");
    await vi.waitFor(() => expect(text()).toContain("Press New."));
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull());
    expect(document.activeElement).toBe(button);
  });

  it("points at the real button", async () => {
    await using screen = await renderOnDesktop(
      <>
        <button type="button" data-guide="automations-new">
          New
        </button>
        <HelpButton />
      </>,
    );
    await screen.getByRole("button", { name: "Help" }).click();
    await screen.getByRole("button", { name: "How do I make one?" }).click();
    await screen.getByRole("button", { name: "Show me where" }).click();
    const target = screen.getByRole("button", { name: "New" }).element() as HTMLElement;
    expect(target.dataset.guideRing).toBe("true");
    expect(document.activeElement).toBe(target);
  });

  it("has no ? while projects come first, and opens from the profile menu", async () => {
    projects.first = true;
    try {
      await using screen = await renderOnDesktop(
        <>
          <button type="button" data-profile-menu="">
            Sam
          </button>
          <HelpButton />
        </>,
      );
      expect(screen.container.querySelector('[aria-label="Help"]')).toBeNull();
      openHelp();
      await vi.waitFor(() => expect(text()).toContain("Help"));
      await userEvent.keyboard("{Escape}");
      await vi.waitFor(() =>
        expect(document.activeElement?.hasAttribute("data-profile-menu")).toBe(true),
      );
    } finally {
      projects.first = false;
    }
  });
});
