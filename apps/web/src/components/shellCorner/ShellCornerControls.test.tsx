// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

const viewport = vi.hoisted(() => ({ width: 1440 }));

vi.mock("@effect/atom-react", () => ({ useAtomValue: () => [] }));
vi.mock("~/state/server", () => ({ primaryServerKeybindingsAtom: {} }));
vi.mock("~/keybindings", () => ({ shortcutLabelForCommand: () => "Ctrl+\\" }));
vi.mock("../twoState/PhoneDrawerExtras", () => ({
  PhoneNewChatButton: () => <button aria-label="New chat" />,
}));
vi.mock("../twoState/useViewportWidth", () => ({ useViewportWidth: () => viewport.width }));

import { ShellCornerControls } from "./ShellCornerControls";

const render = () => {
  const element = document.createElement("div");
  element.innerHTML = renderToStaticMarkup(<ShellCornerControls />);
  return element;
};

describe("shell corner", () => {
  it("offers the split view toggle only where the window can split", () => {
    expect(render().querySelector("[aria-label='Split view']")?.hasAttribute("aria-pressed")).toBe(
      true,
    );
    viewport.width = 1024;
    expect(render().querySelector("[aria-label='Split view']")).toBeNull();
    viewport.width = 1440;
  });

  it("shows New chat only on a phone", () => {
    viewport.width = 390;
    expect(render().querySelector("[aria-label='New chat']")).not.toBeNull();
    viewport.width = 1440;
    expect(render().querySelector("[aria-label='New chat']")).toBeNull();
  });
});
