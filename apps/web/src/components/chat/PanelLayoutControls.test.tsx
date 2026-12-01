import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

import { PanelLayoutControls, type PanelLayoutControlsProps } from "./PanelLayoutControls";

// The layout menu has its own hooks; its trigger is the only button this test needs.
vi.mock("../split/SplitLayoutMenu", () => ({
  SplitLayoutMenu: () => <button type="button" aria-label="Choose pane layout" />,
}));

const props: PanelLayoutControlsProps = {
  terminalAvailable: true,
  terminalOpen: false,
  terminalShortcutLabel: null,
  threadPanelOpen: false,
  threadPanelPresentation: "inline",
  threadPanelShortcutLabel: null,
  rightPanelAvailable: true,
  rightPanelOpen: false,
  rightPanelShortcutLabel: null,
  onToggleTerminal: () => {},
  onToggleThreadPanel: () => {},
  onToggleRightPanel: () => {},
};

const countButtons = (html: string) => html.match(/<button\b/g)?.length ?? 0;

describe("PanelLayoutControls", () => {
  it("groups the layout, terminal and side panel toggles into one menu on a chat pane", () => {
    const html = renderToStaticMarkup(
      <PanelLayoutControls {...props} showSplitLayoutControl showTerminalControl />,
    );
    expect(html).toContain('aria-label="Choose pane layout"');
    expect(html).not.toContain("Show or hide the terminal");
    expect(html).not.toContain("Show or hide the side panel");
    // The layout menu and chat details; the chat header adds the bell and split view.
    expect(countButtons(html)).toBe(2);
  });

  it("keeps the terminal and side panel toggles where there is no layout menu", () => {
    const html = renderToStaticMarkup(<PanelLayoutControls {...props} showTerminalControl />);
    expect(html).toContain("Show or hide the terminal");
    expect(html).toContain("Show or hide the side panel");
  });
});
