// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { SETTINGS_NAV_GROUPS } from "./settingsSearch";

// Each page panel becomes a marker, so this test proves route wiring and nothing else.
function marker(name: string) {
  return () => <div data-page-panel={name} />;
}

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  createFileRoute: () => (options: { component?: () => ReactNode }) => ({
    options,
    useSearch: () => ({}),
  }),
}));
vi.mock("./SettingsPanels", () => ({
  AppearanceSettingsPanel: marker("appearance"),
  SettingsPagePanel: ({ page }: { page: string }) => <div data-page-panel={page} />,
}));
vi.mock("./SettingsTabPanels", () => ({
  AgentsSettingsPanel: marker("agents"),
  CodeSettingsPanel: marker("source-control"),
  CaptureSettingsPanel: marker("snap-shot"),
  SystemSettingsPanel: marker("system"),
}));
vi.mock("./ConnectionsSettings", () => ({ ConnectionsSettings: marker("environments") }));
vi.mock("./ModelsSettings", () => ({ ModelsSettingsPanel: marker("models") }));
vi.mock("./KeybindingsSettings", () => ({ KeybindingsSettingsPanel: marker("keybindings") }));
vi.mock("./ProjectsSettings", () => ({ ProjectsSettings: marker("projects") }));
vi.mock("./ProviderSettingsPanel", () => ({ ProviderSettingsPanel: marker("providers") }));
vi.mock("./SettingsScopeContext", () => ({
  useSettingsScope: () => ({
    scope: { kind: "all" },
    environment: { environmentId: "env-1" },
  }),
}));

const NAV_PATHS = SETTINGS_NAV_GROUPS.flatMap((group) => group.paths);

let container: HTMLDivElement | undefined;

// Without this flag act() does not flush the render, so every page reads as empty.
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

afterEach(() => {
  container?.remove();
  container = undefined;
  vi.unstubAllGlobals();
});

describe("settings routes", () => {
  it.each(NAV_PATHS)("%s renders its page", async (path) => {
    const slug = path.replace("/settings/", "");
    const { Route } = (await import(`../../routes/_chat.settings.${slug}.tsx`)) as {
      Route: { options: { component: (() => ReactNode) & { preload?: () => Promise<unknown> } } };
    };
    const Page = Route.options.component;
    // The router plugin splits route components into lazy chunks; load it before the render.
    await Page.preload?.();
    container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    await act(async () => root.render(<Page />));
    const marked = container.querySelector("[data-page-panel]");
    expect(marked?.getAttribute("data-page-panel")).toBe(slug);
    await act(async () => root.unmount());
  });
});
