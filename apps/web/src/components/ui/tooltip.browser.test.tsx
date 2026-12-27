import { userEvent } from "vite-plus/test/browser";
import { describe, expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { Tooltip, TooltipGroup, TooltipPopup, TooltipProvider, TooltipTrigger } from "./tooltip";

function Tipped({ name }: { readonly name: string }) {
  return (
    <Tooltip>
      <TooltipTrigger data-testid={name}>{name}</TooltipTrigger>
      <TooltipPopup>{`${name} tip`}</TooltipPopup>
    </Tooltip>
  );
}

const openTip = () =>
  document.querySelector('[data-slot="tooltip-popup"][data-open]')?.textContent ?? null;

async function waitForTip(text: string) {
  const start = performance.now();
  await expect.poll(openTip, { interval: 5, timeout: 3000 }).toBe(text);
  return performance.now() - start;
}

describe("Tooltip group", () => {
  it("waits for the first tooltip, then opens the next one at once, also across areas", async () => {
    await using screen = await render(
      <TooltipGroup>
        <div style={{ display: "flex", gap: 8, padding: 80 }}>
          <Tipped name="first" />
          <Tipped name="second" />
          <TooltipProvider delay={900} closeDelay={0}>
            <Tipped name="third" />
          </TooltipProvider>
        </div>
      </TooltipGroup>,
    );
    const hover = (name: string) =>
      userEvent.hover(screen.container.querySelector(`[data-testid="${name}"]`)!);

    await hover("first");
    expect(openTip()).toBeNull();
    const first = await waitForTip("first tip");
    await hover("second");
    const second = await waitForTip("second tip");
    await hover("third");
    const third = await waitForTip("third tip");

    expect(first).toBeGreaterThan(300);
    expect(second).toBeLessThan(250);
    expect(third).toBeLessThan(250);
  });
});
