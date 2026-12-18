import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { act, render } from "../../../test/render";
import { PreviewChromeRow } from "./PreviewChromeRow";

const baseProps = {
  url: "http://localhost:3000/",
  loading: false,
  canGoBack: false,
  canGoForward: false,
  refreshDisabled: false,
  onBack: () => {},
  onForward: () => {},
  onRefresh: () => {},
} as const;

it("shows a Go button while the address is edited, and a click submits it", async () => {
  const onSubmit = vi.fn();
  await using screen = await render(<PreviewChromeRow {...baseProps} onSubmit={onSubmit} />);
  const go = () =>
    screen.container.querySelector<HTMLButtonElement>('[aria-label="Go to address"]');
  const input = screen.container.querySelector<HTMLInputElement>("[data-preview-url-input]")!;
  expect(go()).toBeNull();

  await act(async () => input.focus());
  expect(go()).toBeNull();

  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setValue.call(input, "example.com");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(go()).not.toBeNull();

  const mouseDown = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
  await act(async () => void go()!.dispatchEvent(mouseDown));
  expect(mouseDown.defaultPrevented).toBe(true);

  await act(async () => go()!.click());
  expect(onSubmit).toHaveBeenCalledWith("example.com");
});

it("shows Lasso and X-Ray as mode pills with phone-sized tap targets", async () => {
  const onPick = vi.fn();
  const onXRay = vi.fn();
  const row = (pickActive: boolean, xRayActive: boolean) => (
    <PreviewChromeRow
      {...baseProps}
      onSubmit={() => {}}
      onPickElement={onPick}
      onToggleXRay={onXRay}
      pickActive={pickActive}
      xRayActive={xRayActive}
    />
  );
  await using screen = await render(row(false, false));
  const pill = (name: string) => page.getByRole("button", { name }).element();
  const tokens = (name: string) => pill(name).className.split(/\s+/);

  for (const name of ["Lasso", "X-Ray"]) {
    expect(pill(name).getAttribute("aria-pressed")).toBe("false");
    expect(tokens(name)).toContain("min-h-11");
    expect(tokens(name)).toContain("sm:h-7");
    expect(tokens(name)).not.toContain("bg-state");
  }

  await screen.rerender(row(true, false));
  expect(pill("Lasso").getAttribute("aria-pressed")).toBe("true");
  for (const token of ["bg-state", "text-state-foreground", "border-state"]) {
    expect(tokens("Lasso")).toContain(token);
  }
  expect(tokens("X-Ray")).not.toContain("bg-state");

  await screen.rerender(row(false, true));
  expect(pill("X-Ray").getAttribute("aria-pressed")).toBe("true");
  expect(tokens("X-Ray")).toContain("bg-state");

  await userEvent.click(page.getByRole("button", { name: "Lasso" }));
  await userEvent.click(page.getByRole("button", { name: "X-Ray" }));
  expect(onPick).toHaveBeenCalledTimes(1);
  expect(onXRay).toHaveBeenCalledTimes(1);
});
