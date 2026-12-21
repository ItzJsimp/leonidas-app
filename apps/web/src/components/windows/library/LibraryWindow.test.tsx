import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

const tab = vi.hoisted(() => ({ id: "skills" }));

// The window frame needs the router; render its body for one tab instead.
vi.mock("~/components/twoState/RailWindow", async (original) => ({
  ...(await original<typeof import("~/components/twoState/RailWindow")>()),
  RailWindow: (props: { children: (tab: string, select: () => void) => ReactNode }) =>
    props.children(tab.id, () => {}),
}));
vi.mock("./SkillsLibrary", () => ({ SkillsLibrary: () => <p>skills-home</p> }));
vi.mock("~/components/settings/ReplyStyleSettingsRow", () => ({
  ReplyStyleSettingsRow: () => <p>reply-styles</p>,
}));
vi.mock("~/components/settings/SettingsScopeContext", () => ({
  SettingsScopeProvider: (props: { children: ReactNode }) => props.children,
}));
vi.mock("~/state/environments", () => ({ usePrimaryEnvironmentId: () => null }));

import { LibraryWindow } from "./LibraryWindow";

const renderTab = (id: string) => {
  tab.id = id;
  return renderToStaticMarkup(<LibraryWindow />);
};

describe("LibraryWindow", () => {
  it("opens on the skills home", () => {
    expect(renderTab("skills")).toContain("skills-home");
  });

  it("shows reply styles under the tab header", () => {
    const html = renderTab("reply-styles");
    expect(html).toContain("reply-styles");
    expect(html).toContain("Packs");
  });

  it("lists the starter packs with no dead promise text", () => {
    const html = renderTab("packs");
    expect(html).toContain("welcome steps");
    expect(html).toMatch(/\d+ skills?</);
    expect(html).not.toMatch(/coming|not listed/i);
  });
});
