import { describe, expect, it } from "vite-plus/test";

import { LEGACY_SETTINGS_PAGES, resolveLegacySettingsRedirect } from "./legacySettingsRoutes";
import {
  SETTINGS_NAV_GROUPS,
  SETTINGS_SEARCH_ITEMS,
  SETTINGS_SECTION_LABELS,
  type SettingsPath,
} from "./settingsSearch";

const settingsSources = import.meta.glob<string>("./*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
});
const routeSources = import.meta.glob<string>("../../routes/_chat.settings.*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
});
const read = (file: string): string => {
  const source = settingsSources[`./${file}`];
  expect(source, file).toBeDefined();
  return source!;
};
const routeSource = (slug: string): string | undefined =>
  routeSources[`../../routes/_chat.settings.${slug}.tsx`];

const NAV_PATHS = SETTINGS_NAV_GROUPS.flatMap((group) => group.paths);

/** The block of a settings page inside the shared page panel. */
function pageBlock(source: string, page: string): string {
  const start = source.indexOf(`page === "${page}"`);
  expect(start, `page block ${page}`).toBeGreaterThan(-1);
  const next = source.indexOf('{page === "', start + 10);
  return source.slice(start, next === -1 ? undefined : next);
}

describe("settings pages", () => {
  it("lists exactly the 12 tabs, each group with a heading", () => {
    expect(new Set(NAV_PATHS).size).toBe(NAV_PATHS.length);
    expect(NAV_PATHS.map((path) => SETTINGS_SECTION_LABELS[path])).toEqual([
      "General",
      "Appearance",
      "Chats",
      "AI accounts",
      "Local models",
      "Agents",
      "Code",
      "Project",
      "Computers",
      "Capture",
      "Shortcuts",
      "System",
    ]);
    expect(NAV_PATHS.toSorted()).toEqual(
      (Object.keys(SETTINGS_SECTION_LABELS) as SettingsPath[]).toSorted(),
    );
    expect(SETTINGS_NAV_GROUPS.map((group) => group.heading)).toEqual([
      "App",
      "AI",
      "Work",
      "Device",
    ]);
  });

  it.each(NAV_PATHS)("%s has a route file", (path) => {
    const slug = path.replace("/settings/", "");
    expect(routeSource(slug)).toBeDefined();
  });

  it("points every search item at a page in the nav", () => {
    const stray = SETTINGS_SEARCH_ITEMS.filter((item) => !NAV_PATHS.includes(item.to));
    expect(stray.map((item) => item.id)).toEqual([]);
  });

  describe("protected Leonidas pages stay reachable from the nav", () => {
    const panels = read("SettingsPanels.tsx");
    const cases: ReadonlyArray<readonly [string, SettingsPath, string]> = [
      ["Models", "/settings/models", "ModelsSettingsPanel"],
      ["AI services and accounts", "/settings/providers", "ProviderSettingsPanel"],
    ];
    it.each(cases)("%s", (_label, path, component) => {
      const slug = path.replace("/settings/", "");
      expect(NAV_PATHS).toContain(path);
      expect(routeSource(slug)).toContain(component);
    });

    // Page, then the component its panel renders. The shared panel is scanned per page block.
    const rows: ReadonlyArray<readonly [string, string, string]> = [
      ["Usage analytics", "general", "<UsageAnalyticsSettings"],
      ["Login item", "general", "<LoginItemSettings"],
      ["Skill folders", "threads", "SkillFoldersEditor"],
      ["Cache", "system", "<CacheSettings"],
      ["Settings backup", "system", "<SettingsBackupSettings"],
      ["Reset section button", "general", "<ResetSectionButton"],
    ];
    it.each(rows)("%s renders on the %s page", (_label, page, tag) => {
      expect(pageBlock(panels, page)).toContain(tag);
    });

    it("keeps the model cards, GitHub settings and account groups in their pages", () => {
      const models = read("ModelsSettings.tsx");
      for (const card of [
        "TokenReportCard",
        "PcAdvisorCard",
        "ModelCompareCard",
        "OllamaAccountNotice",
        "ArtificialAnalysisKeySettings",
      ]) {
        expect(models).toContain(`<${card}`);
      }
      expect(read("ProviderSettingsPanel.tsx")).toContain("ProviderAccountGroups");
      expect(read("ProviderSettingsPanel.tsx")).toContain("ConnectAccountDialog");
      const sourceControl = read("SourceControlSettings.tsx");
      expect(sourceControl).toContain("<GitHubAccountSettings");
      expect(sourceControl).toContain("<GitHubTokenSettings");
      expect(read("ConnectionsSettings.tsx")).toContain("<GitHubRoutingSettings");
      expect(read("SettingsTabPanels.tsx")).toContain("<VoiceSettingsRow");
      expect(read("ProjectDefaultsSettings.tsx")).toContain("<ReasoningEffortSettings");
    });
  });
});

describe("old settings links", () => {
  it.each([
    ["chat", "threads", "composer"],
    ["diffs", "source-control", "diffs"],
    ["worktrees", "source-control", "storage-worktrees"],
    ["browser", "agents", "browser-access"],
    ["integrations", "agents", "browser-access"],
    ["devices", "agents", "devices"],
    ["tools", "agents", "tools"],
    ["access", "environments", "network-access-section"],
    ["connections", "environments", ""],
    ["limits", "system", "task-limits"],
    ["maintenance", "system", ""],
    ["storage", "system", "storage-artifacts"],
    ["labs", "system", "labs"],
    ["about", "system", "about"],
    ["archived", "system", "archive"],
  ])("/settings/%s opens /settings/%s#%s", (slug, to, hash) => {
    expect(resolveLegacySettingsRedirect(`/settings/${slug}`, "")).toEqual({
      to: `/settings/${to}`,
      hash,
    });
    // The old route must still match, or the link shows "not found" before the redirect runs.
    expect(routeSource(slug)).toContain(`createFileRoute("/_chat/settings/${slug}")({})`);
  });

  it("covers every old page in the table above", () => {
    expect(Object.keys(LEGACY_SETTINGS_PAGES)).toHaveLength(15);
  });

  it.each([
    ["/settings/integrations", "#device-hub", "/settings/agents", "device-hub"],
    ["/settings/storage", "#storage-worktrees", "/settings/source-control", "storage-worktrees"],
    ["/settings/connections", "#network-access", "/settings/environments", "network-access"],
    ["/settings/about", "#update-track", "/settings/general", "update-track"],
    ["/settings/devices", "#agent-device-access", "/settings/agents", "device-hub"],
    ["/settings/chat", "#unknown", "/settings/threads", "unknown"],
  ])("%s%s follows the row to %s", (pathname, hash, to, anchor) => {
    expect(resolveLegacySettingsRedirect(pathname, hash)).toEqual({ to, hash: anchor });
  });

  it("leaves current pages alone", () => {
    expect(resolveLegacySettingsRedirect("/settings/agents", "")).toBeNull();
    expect(resolveLegacySettingsRedirect("/settings/general", "#theme")).toBeNull();
  });
});
