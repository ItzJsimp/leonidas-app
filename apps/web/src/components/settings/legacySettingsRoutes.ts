import { SETTINGS_SEARCH_ITEMS, type SettingsPath } from "./settingsSearch";

/** Settings pages that became sections, with the tab and section that now hold their rows. */
export const LEGACY_SETTINGS_PAGES: Readonly<
  Record<string, { readonly to: SettingsPath; readonly anchor: string }>
> = {
  "/settings/chat": { to: "/settings/threads", anchor: "composer" },
  "/settings/diffs": { to: "/settings/source-control", anchor: "diffs" },
  "/settings/worktrees": { to: "/settings/source-control", anchor: "storage-worktrees" },
  "/settings/browser": { to: "/settings/agents", anchor: "browser-access" },
  "/settings/integrations": { to: "/settings/agents", anchor: "browser-access" },
  "/settings/devices": { to: "/settings/agents", anchor: "devices" },
  "/settings/tools": { to: "/settings/agents", anchor: "tools" },
  "/settings/access": { to: "/settings/environments", anchor: "network-access-section" },
  "/settings/connections": { to: "/settings/environments", anchor: "" },
  "/settings/limits": { to: "/settings/system", anchor: "task-limits" },
  "/settings/maintenance": { to: "/settings/system", anchor: "" },
  "/settings/storage": { to: "/settings/system", anchor: "storage-artifacts" },
  "/settings/labs": { to: "/settings/system", anchor: "labs" },
  "/settings/about": { to: "/settings/system", anchor: "about" },
  "/settings/archived": { to: "/settings/system", anchor: "archive" },
};

/** Rows that merged into another row. */
const MERGED_ANCHORS: Readonly<Record<string, string>> = {
  "agent-device-access": "device-hub",
  "browser-recording-mouse-presses": "browser-recording-key-presses",
  "in-app-notifications": "thread-notifications",
  "snooze-limited-threads": "auto-resume-limited-threads",
  "subagent-banned-models": "subagent-pinned-models",
};

/**
 * The tab and anchor an old settings link should open, or null when the path is not an old page.
 * A link with a hash goes to the tab that now owns that row.
 */
export function resolveLegacySettingsRedirect(
  pathname: string,
  hash: string,
): { readonly to: SettingsPath; readonly hash: string } | null {
  const page = LEGACY_SETTINGS_PAGES[pathname.replace(/\/$/, "")];
  if (!page) return null;
  const oldAnchor = hash.replace(/^#/, "");
  if (oldAnchor === "") return { to: page.to, hash: page.anchor };
  const anchor = MERGED_ANCHORS[oldAnchor] ?? oldAnchor;
  const item =
    SETTINGS_SEARCH_ITEMS.find((candidate) => candidate.id === anchor) ??
    SETTINGS_SEARCH_ITEMS.find(
      (candidate) => "targetId" in candidate && candidate.targetId === anchor,
    );
  return { to: item?.to ?? page.to, hash: anchor };
}
