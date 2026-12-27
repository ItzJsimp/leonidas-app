import { HOSTED_APP_CHANNEL } from "~/branding";
import { isElectron } from "~/env";
import { isMacPlatform, isWindowsPlatform, normalizeSearchText } from "~/lib/utils";
import { STATIC_KEYBINDING_COMMANDS, type KeybindingCommand } from "@t3tools/contracts";
import type { EnvironmentId } from "@t3tools/contracts";
import type { EnvironmentConnectionPhase } from "@t3tools/client-runtime/connection";
import { sourceControlClients } from "@t3tools/client-runtime/source-control-clients";
import { DEFAULT_KEYBINDINGS } from "@t3tools/shared/keybindings";
import { commandLabel } from "./KeybindingsSettings.logic";
import {
  validateSettingsScopeSearch,
  type ResolvedSettingsScope,
  type SettingsScopeSearch,
} from "./settingsScope";

export type SettingsPath =
  | "/settings/general"
  | "/settings/appearance"
  | "/settings/threads"
  | "/settings/providers"
  | "/settings/models"
  | "/settings/agents"
  | "/settings/source-control"
  | "/settings/projects"
  | "/settings/environments"
  | "/settings/snap-shot"
  | "/settings/keybindings"
  | "/settings/system";

export type SettingsSearchScope =
  | "environment"
  | "environment-defaults"
  | "project-defaults"
  | "project"
  | "checkout"
  | "connections";

export interface SettingsSearchItem {
  readonly id: string;
  readonly title: string;
  readonly to: SettingsPath;
  readonly targetId?: string;
  readonly searchTerms?: ReadonlyArray<string>;
  /** `null` marks a device row on a page whose other rows have a scope. */
  readonly scope?: SettingsSearchScope | null;
  /** Sits in the folded "Advanced settings" part of its section. */
  readonly advanced?: boolean;
  readonly desktopOnly?: boolean;
  readonly macOnly?: boolean;
  readonly windowsOnly?: boolean;
  readonly releaseChannelOnly?: boolean;
  readonly cloudOnly?: boolean;
  readonly environmentOnly?: boolean;
  readonly providerSettingsOnly?: boolean;
  readonly macProviderSettingsOnly?: boolean;
  readonly localBackendManagementOnly?: boolean;
  readonly localEnvironmentOnly?: boolean;
  readonly wslAvailableOnly?: boolean;
  readonly managedTunnelOnly?: boolean;
  readonly secondary?: boolean;
  readonly requiresThreadAutoSettlement?: boolean;
}

export interface SettingsSearchAvailability {
  /** Tabs with nothing to show right now. */
  readonly hiddenPaths?: ReadonlySet<SettingsPath>;
  readonly localEnvironmentDisabled?: boolean;
  readonly hasCloudPublicConfig: boolean;
  readonly hasEnvironment: boolean;
  readonly hasProviderSettingsEnvironment: boolean;
  readonly hasMacProviderSettingsEnvironment: boolean;
  readonly canManageLocalBackend: boolean;
  readonly isWslSettingsRowVisible: boolean;
  readonly hasThreadAutoSettlement: boolean;
  readonly managedTunnelActive?: boolean;
}

export const SETTINGS_SECTION_LABELS: Readonly<Record<SettingsPath, string>> = {
  "/settings/general": "General",
  "/settings/appearance": "Appearance",
  "/settings/threads": "Chats",
  "/settings/providers": "AI accounts",
  "/settings/models": "Local models",
  "/settings/agents": "Agents",
  "/settings/source-control": "Code",
  "/settings/projects": "Project",
  "/settings/environments": "Computers",
  "/settings/snap-shot": "Capture",
  "/settings/keybindings": "Shortcuts",
  "/settings/system": "System",
};

/** Sidebar order, grouped by the object the user changes. Project shows only with a project selected. */
export const SETTINGS_NAV_GROUPS: ReadonlyArray<{
  readonly heading: string;
  readonly paths: ReadonlyArray<SettingsPath>;
}> = [
  { heading: "App", paths: ["/settings/general", "/settings/appearance"] },
  {
    heading: "AI",
    paths: ["/settings/threads", "/settings/providers", "/settings/models", "/settings/agents"],
  },
  {
    heading: "Work",
    paths: ["/settings/source-control", "/settings/projects", "/settings/environments"],
  },
  {
    heading: "Device",
    paths: ["/settings/snap-shot", "/settings/keybindings", "/settings/system"],
  },
];

const NO_HIDDEN_PATHS: ReadonlySet<SettingsPath> = new Set();
// Every row on these tabs needs the main computer or the desktop app.
const COMPUTER_ONLY_PATHS: ReadonlySet<SettingsPath> = new Set([
  "/settings/models",
  "/settings/snap-shot",
]);

/** Tabs with nothing to show: the hosted web app has no main computer, so these stay empty. */
export function hiddenSettingsPaths(hasMainComputer: boolean): ReadonlySet<SettingsPath> {
  return hasMainComputer ? NO_HIDDEN_PATHS : COMPUTER_ONLY_PATHS;
}

/** The tabs to list. The open tab always stays, so a link to a hidden tab still shows its place. */
export function visibleSettingsNavGroups(input: {
  readonly hiddenPaths: ReadonlySet<SettingsPath>;
  readonly showProject: boolean;
  readonly activePath: string;
}): typeof SETTINGS_NAV_GROUPS {
  return SETTINGS_NAV_GROUPS.map((group) => ({
    ...group,
    paths: group.paths.filter((to) =>
      to === "/settings/projects"
        ? input.showProject
        : to === input.activePath || !input.hiddenPaths.has(to),
    ),
  })).filter((group) => group.paths.length > 0);
}

/** Anchor id of the first row bound to `command` on the Keybindings page. */
export function keybindingSearchAnchorId<Command extends KeybindingCommand>(command: Command) {
  return `keybinding-${command}` as const;
}

const KEYBINDING_SEARCH_ITEMS = STATIC_KEYBINDING_COMMANDS.toSorted((left, right) =>
  commandLabel(left).localeCompare(commandLabel(right)),
).map((command) => {
  const defaultKeys = DEFAULT_KEYBINDINGS.filter((binding) => binding.command === command).map(
    (binding) => binding.key,
  );
  return {
    id: keybindingSearchAnchorId(command),
    title: commandLabel(command),
    to: "/settings/keybindings" as const,
    searchTerms: [command, ...defaultKeys],
    secondary: true,
    ...(defaultKeys.length === 0 ? { targetId: "keybindings" } : {}),
  };
});

export function sourceControlHostSettingsSearchId(kind: string) {
  return `source-control-host-${kind}` as const;
}

const SOURCE_CONTROL_HOST_SEARCH_ITEMS = sourceControlClients.definitions.flatMap((definition) =>
  definition.settings && definition.kind !== "github"
    ? [
        {
          id: sourceControlHostSettingsSearchId(definition.kind),
          title: `${definition.label} sign-in`,
          to: "/settings/source-control" as const,
          searchTerms: [
            `${definition.label} ${Object.keys(definition.settings.fields).join(" ")} token credentials sign in`,
          ],
          environmentOnly: true,
          scope: "environment-defaults" as const,
        },
      ]
    : [],
);

export const SETTINGS_SEARCH_ITEMS = [
  {
    id: "storage-worktree-keep-when",
    targetId: "storage-worktrees",
    title: "What protects a copy from cleanup",
    to: "/settings/source-control",
    scope: "project-defaults",
    searchTerms: [
      "keep separate copies that have changes",
      "keep worktrees with local changes any local files uncommitted changes edited tracked files ignored env build output cleanup",
    ],
  },
  {
    id: "storage-delete-now",
    title: "Delete now",
    to: "/settings/system",
    scope: "environment-defaults",
    searchTerms: ["storage cleanup run now results report removed kept failed"],
  },
  {
    id: "storage-worktrees",
    title: "Separate copy cleanup",
    to: "/settings/source-control",
    scope: "project-defaults",
    searchTerms: [
      "worktree cleanup disk storage delete deleted archived threads old inactive merged unchanged worktrees retention days project inherit off custom",
    ],
  },
  {
    id: "storage-worktrees-location",
    title: "Separate copy location",
    to: "/settings/source-control",
    scope: "environment-defaults",
    searchTerms: ["worktree location worktree location folder directory path drive external disk"],
  },
  {
    id: "storage-artifacts",
    title: "Artifacts and logs",
    to: "/settings/system",
    scope: "environment-defaults",
    searchTerms: [
      "Delete old files",
      "disk storage browser screenshots captures rotated logs cleanup retention",
    ],
  },
  {
    id: "project-defaults",
    title: "Project defaults and project settings",
    to: "/settings/threads",
    scope: "project-defaults",
    searchTerms: [
      "project defaults and overrides model workspace environments projects inheritance checkout",
    ],
  },
  {
    id: "project-overview",
    title: "Project overview",
    to: "/settings/projects",
    searchTerms: ["Danger", "name icon emoji image checkout remove delete"],
  },
  {
    id: "default-model",
    title: "Default model",
    to: "/settings/threads",
    scope: "project-defaults",
    searchTerms: ["new thread project provider reasoning effort"],
  },
  {
    id: "fallback-model",
    title: "Fallback model",
    to: "/settings/threads",
    scope: "environment-defaults",
    searchTerms: ["New chats", "usage limit out of usage backup switch model quota"],
  },
  {
    id: "default-permissions",
    title: "Permissions",
    to: "/settings/threads",
    scope: "project-defaults",
    searchTerms: [
      "new thread default runtime mode supervised approvals auto accept edits full access",
    ],
  },
  {
    id: "reply-style",
    title: "Reply style",
    to: "/settings/threads",
    scope: "project-defaults",
    searchTerms: ["reply style preset tone dock tldr output format answer shape"],
  },
  {
    id: "color-scheme",
    title: "Color scheme",
    to: "/settings/appearance",
    searchTerms: ["Colors & themes", "appearance light dark system mode"],
    targetId: "appearance",
  },
  {
    id: "theme",
    title: "Themes",
    to: "/settings/appearance",
    searchTerms: ["Colors & themes", "appearance colors palette custom import"],
    targetId: "appearance",
  },
  {
    // Prefixed because the slider control already owns the `appearance-contrast` id.
    id: "setting-appearance-contrast",
    advanced: true,
    title: "Interface contrast",
    to: "/settings/appearance",
    searchTerms: ["colors borders interface contrast"],
  },
  {
    // Prefixed because the slider control already owns the `glass-opacity` id.
    id: "setting-glass-opacity",
    advanced: true,
    title: "Glass opacity",
    to: "/settings/appearance",
    searchTerms: ["transparent transparency solid menus dialogs composer"],
  },
  {
    id: "setting-wallpaper",
    title: "Wallpaper",
    to: "/settings/appearance",
    searchTerms: ["background image picture photo upload blur brightness image contrast"],
  },
  {
    id: "setting-leonidas-grid",
    title: "Leonidas grid",
    to: "/settings/appearance",
    searchTerms: ["drafting background lines theme"],
  },
  {
    id: "setting-leonidas-glow",
    title: "Crimson glow",
    to: "/settings/appearance",
    searchTerms: ["ambient red light strength theme"],
  },
  {
    id: "setting-leonidas-reset",
    title: "Reset to Leonidas",
    to: "/settings/appearance",
    searchTerms: ["default theme restore grid glow"],
  },
  {
    id: "diff-color-scheme",
    title: "Colors for changes",
    to: "/settings/source-control",
    scope: null,
    searchTerms: [
      "Changes view",
      "diff colors red green blue orange additions deletions changes counts palette colorblind",
    ],
  },
  {
    id: "chat-width",
    title: "Chat width",
    to: "/settings/appearance",
    searchTerms: ["wide full width column layout messages composer monitor"],
  },
  {
    id: "shared-panel-width",
    title: "Same side panel width in every chat",
    to: "/settings/appearance",
    searchTerms: ["shared right panel changes browser resize size all chats"],
  },
  {
    id: "word-help",
    title: "Word help",
    to: "/settings/appearance",
    searchTerms: ["explain words jargon glossary dictionary terms meaning learn underline"],
  },
  {
    id: "always-animate",
    title: "Always animate",
    to: "/settings/appearance",
    searchTerms: ["animation motion missing windows reduced effects"],
  },
  {
    id: "calm-motion",
    title: "Motion",
    to: "/settings/appearance",
    searchTerms: [
      "panel animations ",
      "calm motion",
      "calm reduce motion animation animations off still",
    ],
  },
  {
    id: "environment-identification",
    title: "Build label",
    to: "/settings/appearance",
    searchTerms: ["environment identification dev nightly artwork pill label hide none"],
    // The setting is stage-dependent, so its parent section is the stable destination.
    targetId: "appearance-interface",
  },
  {
    id: "interface-font",
    title: "Interface font",
    to: "/settings/appearance",
    searchTerms: ["typography family size system sans"],
  },
  {
    id: "prompt-font",
    advanced: true,
    title: "Message font",
    to: "/settings/appearance",
    searchTerms: ["prompt font typography family size composer input"],
  },
  {
    id: "code-font",
    title: "Code font",
    to: "/settings/appearance",
    searchTerms: ["typography family size monospace code blocks diffs file previews"],
  },
  {
    id: "terminal-font",
    advanced: true,
    title: "Terminal font",
    to: "/settings/appearance",
    searchTerms: ["typography family size monospace output"],
  },
  {
    id: "font-smoothing",
    advanced: true,
    title: "Font smoothing",
    to: "/settings/appearance",
    searchTerms: ["typography text grayscale anti aliasing macos thin"],
    macOnly: true,
  },
  {
    id: "word-wrap",
    title: "Wrap long lines",
    to: "/settings/source-control",
    scope: null,
    searchTerms: ["Changes view", "word wrap", "long lines code blocks tables diffs file previews"],
  },
  {
    id: "appearance-tabs",
    title: "Show in sidebar",
    to: "/settings/appearance",
    scope: null,
    searchTerms: ["tabs marketing content team hide"],
  },
  {
    id: "project-grouping",
    title: "Project grouping",
    to: "/settings/appearance",
    scope: null,
    searchTerms: ["combine matching repositories environments sidebar"],
  },
  {
    id: "project-order",
    title: "Project order",
    to: "/settings/appearance",
    scope: null,
    searchTerms: ["sort projects sidebar manual created recent"],
  },
  {
    id: "snooze-options",
    advanced: true,
    title: "Snooze options",
    to: "/settings/threads",
    searchTerms: ["snooze presets times later tonight tomorrow next week remind"],
    environmentOnly: true,
    scope: "environment-defaults",
  },
  {
    id: "auto-handoff",
    advanced: true,
    title: "Offer a handoff when a chat is full",
    to: "/settings/threads",
    searchTerms: [
      "auto handoff automatic context full compact brief fresh session new chat tokens",
    ],
  },
  {
    id: "auto-resume-limited-threads",
    title: "When a chat hits a usage limit",
    to: "/settings/threads",
    searchTerms: [
      "pause chats that reach a usage limit snooze limited threads usage quota rate limit reset wake recover continue",
      "auto-continue after a usage limit",
      "auto-resume limited threads usage quota rate limit reset recover continue",
    ],
  },
  {
    id: "subagent-free-tier-models",
    advanced: true,
    title: "Helper models that start without asking",
    to: "/settings/agents",
    scope: "project-defaults",
    searchTerms: [
      "subagent models that start without asking",
      "subagent spawn tier free confirm card approval premium model haiku opus cost",
    ],
  },
  {
    id: "subagent-agent-starts",
    title: "Let agents start helpers",
    to: "/settings/agents",
    scope: "project-defaults",
    searchTerms: [
      "let agents start helpers on their own",
      "subagent helper agent spawn switch off stop automatic delegate on their own",
    ],
  },
  {
    id: "subagent-max-running",
    title: "Helpers at once",
    to: "/settings/agents",
    scope: "project-defaults",
    searchTerms: ["subagent helper limit cap at once parallel running maximum children"],
  },
  {
    id: "subagent-pinned-models",
    advanced: true,
    title: "Helper model preferences",
    to: "/settings/agents",
    scope: "project-defaults",
    searchTerms: [
      "models agents never start as helpers subagent ban banned block exclude never model rank ranking helper",
      "models agents prefer as helpers",
      "subagent pin pinned prefer favorite first model rank ranking helper",
    ],
  },
  {
    id: "subagent-daily-cap",
    title: "Daily spend cap",
    to: "/settings/agents",
    scope: "project-defaults",
    searchTerms: [
      "daily spend cap for agents",
      "agent subagent daily cost cap budget limit dollars spend warning spawn",
    ],
  },
  {
    id: "working-shelf",
    title: "Working section",
    to: "/settings/appearance",
    scope: null,
    searchTerms: [
      "working section (beta)",
      "hide fold running monitoring threads inbox sidebar shelf",
    ],
  },
  {
    id: "auto-settle-inactive-threads",
    title: "Mark inactive chats as done",
    to: "/settings/threads",
    searchTerms: ["auto-settle inactive threads sidebar inactivity days no activity automatically"],
    requiresThreadAutoSettlement: true,
    scope: "project-defaults",
  },
  {
    id: "auto-settle-merged-threads",
    title: "Mark merged chats as done",
    to: "/settings/threads",
    searchTerms: ["auto-settle merged threads pull request merge closed automatically sidebar"],
    requiresThreadAutoSettlement: true,
    scope: "project-defaults",
  },
  {
    id: "days-before-auto-settle",
    title: "Days of no activity before a chat is marked as done",
    to: "/settings/threads",
    targetId: "auto-settle-inactive-threads",
    searchTerms: ["days of inactivity before auto-settle thread timeout activity sidebar"],
    requiresThreadAutoSettlement: true,
    scope: "project-defaults",
  },
  {
    id: "cache-warnings",
    title: "Cache warnings",
    to: "/settings/system",
    scope: "environment-defaults",
    searchTerms: [
      "cache caching ttl expiry snooze mute model effort account history reuse prompt tokens",
    ],
  },
  {
    id: "thread-notifications",
    title: "Notifications",
    to: "/settings/general",
    targetId: "notifications",
    searchTerms: [
      "in-app notifications notification toast popup completion input approval failure",
      "chat notifications",
      "thread notifications notification sound alert completion input approval desktop",
    ],
  },
  {
    id: "notification-quiet-hours",
    title: "Quiet hours",
    to: "/settings/general",
    targetId: "notifications",
    searchTerms: ["notification silence mute night do not disturb sleep sound alert"],
  },
  {
    id: "settings-backup",
    title: "Export and import settings",
    to: "/settings/system",
    scope: "environment-defaults",
    targetId: "settings-backup-section",
    searchTerms: ["backup restore transfer sync json file share baseline"],
  },
  {
    id: "keep-awake",
    title: "Keep this computer awake while agents work",
    to: "/settings/general",
    scope: "environment-defaults",
    searchTerms: ["sleep standby caffeine power idle long runs"],
  },
  {
    id: "start-with-computer",
    title: "Start with computer",
    to: "/settings/general",
    targetId: "startup",
    desktopOnly: true,
    searchTerms: ["launch login startup boot open at login auto start"],
  },
  {
    id: "default-reasoning-effort",
    title: "Reasoning effort",
    to: "/settings/threads",
    searchTerms: ["thinking effort low medium high reasoning level new chats"],
  },
  {
    id: "notification-volume",
    title: "Notification volume",
    to: "/settings/general",
    targetId: "notifications",
    searchTerms: ["notification sound loud quiet level"],
  },
  {
    id: "time-format",
    title: "Time format",
    to: "/settings/general",
    searchTerms: ["timestamp clock locale system browser os 12 hour 24 hour"],
  },
  {
    id: "hide-whitespace-changes",
    title: "Hide whitespace-only changes",
    to: "/settings/source-control",
    scope: null,
    targetId: "diffs",
    searchTerms: [
      "Changes view",
      "hide space-only changes",
      "hide whitespace changes diff ignore spaces edits default",
    ],
  },
  {
    id: "default-diff-file-state",
    title: "Changed files start collapsed",
    to: "/settings/source-control",
    scope: null,
    targetId: "diffs",
    searchTerms: [
      "Changes view",
      "default state of changed files",
      "default diff file state collapsed expanded collapse expand files pull request pr code tab",
    ],
  },
  {
    id: "proactive-panels",
    title: "Open panels when the AI changes files",
    to: "/settings/source-control",
    scope: null,
    searchTerms: [
      "Changes view",
      "proactive panels",
      "automatically open diff pull request pr right panel agent completion",
    ],
  },
  {
    id: "skill-folders",
    advanced: true,
    title: "Skill folders",
    to: "/settings/threads",
    scope: null,
    searchTerms: ["group organize skills folders collections slash menu"],
  },
  {
    id: "prompt-prediction",
    title: "Message prediction",
    to: "/settings/threads",
    scope: null,
    targetId: "composer",
    searchTerms: ["prompt prediction scribe history ghost text autocomplete tab suggestions"],
  },
  {
    id: "composer-rich-text",
    title: "Rich text",
    to: "/settings/threads",
    scope: null,
    targetId: "composer",
    searchTerms: [
      "rich text message box",
      "rich text composer composer rich text tiptap bold italic markdown styled wysiwyg",
    ],
  },
  {
    id: "composer-collapse",
    title: "Shrink when you scroll",
    to: "/settings/threads",
    scope: null,
    targetId: "composer",
    searchTerms: [
      "shrink the message box when you scroll",
      "collapse composer on scroll composer rest resting scroll wheel conversation timeline shrink minimize",
    ],
  },
  {
    id: "send-shortcut",
    title: "Send shortcut",
    to: "/settings/threads",
    scope: null,
    searchTerms: ["enter return command ctrl multiline prompt new line composer"],
  },
  {
    id: "follow-up-behavior",
    title: "Sending during a reply",
    to: "/settings/threads",
    scope: null,
    searchTerms: [
      "sending a message during a reply",
      "follow-up behavior queue steer running turn send default behavior composer",
    ],
  },
  {
    id: "background-activity",
    advanced: true,
    title: "Background activity",
    to: "/settings/system",
    scope: "environment-defaults",
    searchTerms: [
      "Upkeep",
      "balanced performance battery saver advanced git fetch provider health refresh host power monitor idle policy",
    ],
  },
  {
    id: "new-threads",
    title: "New chats",
    to: "/settings/threads",
    scope: "project-defaults",
    searchTerms: ["new threads default workspace mode draft local worktree"],
  },
  {
    id: "worktree-submodules",
    advanced: true,
    title: "Submodules",
    to: "/settings/source-control",
    scope: "project-defaults",
    searchTerms: [
      "New separate copies",
      "git submodule init recursive top-level none worktree leonidas.json t3.json",
    ],
  },
  {
    id: "start-from-origin",
    title: "Start from the latest remote branch",
    to: "/settings/source-control",
    scope: "project-defaults",
    searchTerms: [
      "New separate copies",
      "start from origin",
      "new worktrees start remote origin latest fetched branch local",
    ],
  },
  {
    id: "add-project-starts-in",
    advanced: true,
    title: "Add project starts in",
    to: "/settings/source-control",
    scope: "environment-defaults",
    searchTerms: ["Project folders", "base directory folder browser path home"],
  },
  {
    id: "retro-before-archive",
    advanced: true,
    title: "Write a retro before archiving",
    to: "/settings/threads",
    scope: null,
    searchTerms: ["retro before archive", "auto retro big chat prompt cache skip"],
  },
  {
    id: "agent-activity",
    title: "Agent activity",
    to: "/settings/threads",
    scope: null,
    searchTerms: ["simple detailed working line tool calls commands steps chat"],
  },
  {
    id: "open-chats-at-last-message",
    title: "Open chats at my last message",
    to: "/settings/threads",
    scope: null,
    searchTerms: ["scroll position start jump top bottom end reply reading chat behavior"],
  },
  {
    id: "tool-call-visibility",
    title: "Show tool calls",
    to: "/settings/threads",
    scope: null,
    searchTerms: ["hide commands file edits searches steps failed only none quiet chat behavior"],
  },
  {
    id: "quit-confirmation",
    title: "Quit key behavior",
    to: "/settings/general",
    searchTerms: [
      "quit shortcut",
      "confirmation desktop app exit direct hold double click press twice",
    ],
    desktopOnly: true,
  },
  {
    id: "text-generation-model",
    title: "Model for writing text",
    to: "/settings/agents",
    scope: "project-defaults",
    searchTerms: [
      "model for source control text override generated commit change request pr titles descriptions branch bookmark",
      "text generation model generated thread titles source control content default provider",
    ],
  },
  {
    id: "thread-title-instructions",
    advanced: true,
    title: "Chat title instructions",
    to: "/settings/threads",
    scope: "project-defaults",
    searchTerms: ["generated thread titles prompt custom style naming rename regenerate"],
  },
  {
    id: "app-version",
    title: "Version",
    to: "/settings/system",
    scope: null,
    searchTerms: ["about check for updates download install upgrade release"],
  },
  {
    id: "auto-update",
    title: "Install updates automatically",
    to: "/settings/general",
    scope: null,
    searchTerms: ["Updates", "update when idle or on quit"],
    desktopOnly: true,
  },
  {
    id: "update-track",
    advanced: true,
    title: "Update channel",
    to: "/settings/general",
    scope: null,
    searchTerms: [
      "Updates",
      "update type",
      "update track release channel stable latest nightly prerelease",
    ],
    releaseChannelOnly: true,
  },
  {
    id: "cli-command",
    title: "Command line (advanced)",
    to: "/settings/system",
    scope: null,
    searchTerms: ["cli terminal shell path install command line"],
    desktopOnly: true,
  },
  {
    id: "privacy-policy",
    title: "Privacy policy",
    to: "/settings/system",
    scope: null,
    searchTerms: ["telemetry analytics usage data tracking legal opt out"],
  },
  {
    id: "open-source-licenses",
    title: "Open source licenses",
    to: "/settings/system",
    scope: null,
  },
  {
    id: "keybindings",
    title: "Keyboard shortcuts",
    to: "/settings/keybindings",
    searchTerms: ["keybindings keyboard shortcuts hotkeys commands bindings json"],
  },
  {
    id: "snip-shortcut",
    title: "Snip hotkey",
    searchTerms: ["snip screenshot screen capture hotkey ctrl shift x clipboard"],
    to: "/settings/snap-shot",
  },
  {
    id: "snap-shot-enabled",
    title: "Screenshots",
    searchTerms: ["window capture screenshot snapshots"],
    to: "/settings/snap-shot",
  },
  {
    id: "snap-shot-accessibility",
    title: "Include app text",
    to: "/settings/snap-shot",
    targetId: "snap-shot-enabled",
    searchTerms: [
      "capture accessibility data text UI structure elements privacy omit agent context",
    ],
  },
  {
    id: "snap-shot-shortcut",
    title: "Capture shortcut",
    to: "/settings/snap-shot",
    targetId: "snap-shot-enabled",
  },
  {
    id: "snap-shot-shortcut-action",
    title: "Shortcut action",
    to: "/settings/snap-shot",
    targetId: "snap-shot-enabled",
    searchTerms: ["snip screenshot region window overlay capture shortcut"],
  },
  {
    id: "snap-shot-sound",
    title: "Capture sound",
    to: "/settings/snap-shot",
    targetId: "snap-shot-enabled",
  },
  {
    id: "snap-shot-flash",
    title: "Capture effects",
    to: "/settings/snap-shot",
    targetId: "snap-shot-enabled",
    searchTerms: ["capture animations ", "capture flash"],
  },
  {
    id: "providers",
    title: "AI accounts",
    to: "/settings/providers",
    searchTerms: [
      "ai services and accounts",
      "providers agents cli codex claude cursor grok opencode antigravity google sign in sign out install subscription instances authentication api key models configuration binary path config directory endpoint arguments environment variables display name accent color custom favorite hidden auto compact",
    ],
  },
  {
    id: "provider-auto-update",
    title: "Update AI tools automatically",
    to: "/settings/providers",
    searchTerms: ["AI tools", "claude codex cli upgrade version install"],
    providerSettingsOnly: true,
  },
  {
    id: "usage-providers",
    advanced: true,
    title: "Usage sources",
    to: "/settings/providers",
    searchTerms: [
      "usage by ai service",
      "usage providers usage sources CLIProxyAPI CLI proxy hub quota subscription limits management key add remove",
    ],
    providerSettingsOnly: true,
  },
  {
    id: "cursor-keychain-usage",
    title: "Cursor account usage",
    to: "/settings/providers",
    searchTerms: ["cursor macOS keychain usage tokens cost limits permission"],
    providerSettingsOnly: true,
    macProviderSettingsOnly: true,
  },
  {
    id: "agent-browser-access",
    title: "AI browser access",
    to: "/settings/agents",
    scope: "project-defaults",
    searchTerms: [
      "agent browser access allow disable enable open drive preview tools sessions project override",
    ],
  },
  {
    id: "mcp-servers",
    title: "Extra tools (MCP servers)",
    to: "/settings/agents",
    scope: null,
    searchTerms: [
      "mcp servers",
      "mcp tools server reui boardui plugin connector token provider claude codex",
    ],
  },
  {
    id: "image-approval",
    title: "Image approval",
    to: "/settings/agents",
    scope: null,
    searchTerms: ["ask before agent makes image images approval leo_images"],
  },
  {
    id: "device-hosts",
    title: "Computers that run devices",
    to: "/settings/agents",
    scope: null,
    searchTerms: [
      "device hosts ssh remote simulator emulator ios android mac mini identity key connection",
    ],
  },
  {
    id: "device-hub",
    title: "Device access",
    to: "/settings/agents",
    scope: null,
    targetId: "devices",
    searchTerms: [
      "ai device access agent device access allow simulator emulator ios android drive tools sessions",
      "device hub",
      "simulator emulator ios android install start",
    ],
  },
  {
    id: "device-platform-support",
    title: "Simulator support",
    to: "/settings/agents",
    scope: null,
    targetId: "devices",
    searchTerms: ["xcode android studio sdk avd runtime"],
  },
  {
    id: "browser-profiles",
    title: "Browser profiles",
    to: "/settings/agents",
    scope: null,
    targetId: "browser",
  },
  {
    id: "browser-default-profile",
    title: "Default browser profile",
    to: "/settings/agents",
    scope: null,
    targetId: "browser-profiles",
  },
  {
    id: "browser-default-viewport",
    advanced: true,
    title: "Default browser viewport",
    to: "/settings/agents",
    scope: null,
    searchTerms: ["preview size width height device desktop mobile rotate"],
  },
  {
    id: "browser-default-zoom",
    advanced: true,
    title: "Default browser zoom",
    to: "/settings/agents",
    scope: null,
    searchTerms: ["preview page scale tabs percent"],
  },
  {
    id: "browser-default-appearance",
    advanced: true,
    title: "Default browser appearance",
    to: "/settings/agents",
    scope: null,
    searchTerms: ["preview color scheme light dark system os"],
  },
  {
    id: "browser-recording-key-presses",
    title: "Show my input in recordings",
    to: "/settings/agents",
    scope: null,
    searchTerms: [
      "show mouse presses in recordings browser preview clicks buttons drag overlay capture",
      "show key presses in recordings",
      "browser preview keyboard shortcuts keystrokes overlay capture",
    ],
  },
  {
    id: "browser-link-target",
    title: "Open links in",
    to: "/settings/agents",
    scope: null,
    searchTerms: ["links default browser in-app browser external open"],
  },
  {
    id: "browser-auto-show-floating-preview",
    title: "Auto-show floating preview",
    to: "/settings/agents",
    scope: null,
    searchTerms: ["agent opens browser device simulator pop into view hide"],
  },
  {
    id: "automatic-pull",
    title: "Automatically pull",
    to: "/settings/source-control",
    scope: "project-defaults",
    searchTerms: ["auto pull default branch current checkout fast forward upstream"],
  },
  {
    id: "remove-agent-credits-on-merge",
    title: "Remove AI co-author lines",
    to: "/settings/source-control",
    scope: "project-defaults",
    searchTerms: [
      "remove ai credit lines when merging",
      "remove agent credits when merging pull request github squash co-authored-by attribution claude codex generated",
    ],
  },
  {
    id: "pull-request-merge-method",
    title: "Default merge method",
    to: "/settings/source-control",
    scope: "project-defaults",
    searchTerms: ["pull request merge squash rebase last selected"],
  },
  {
    id: "source-control",
    title: "Git",
    to: "/settings/source-control",
    scope: "environment-defaults",
    searchTerms: [
      "source control version control code hosts git github gitlab forgejo gitea tea codeberg bitbucket azure devops hosting integrations credentials scan server environment",
    ],
  },
  {
    id: "worktree-branch-naming",
    title: "Branch naming for separate copies",
    to: "/settings/source-control",
    searchTerms: [
      "Branches, commits and pull requests",
      "worktree branch naming static semantic prefix custom prompt instructions feat fix refactor chore",
    ],
    environmentOnly: true,
    scope: "project-defaults",
  },
  {
    id: "github-accounts",
    title: "GitHub accounts and token",
    to: "/settings/source-control",
    searchTerms: [
      "github gh account login user host enterprise ghes switch multiple accounts disable sign in token personal access token pat api key credential",
    ],
    environmentOnly: true,
    scope: "environment-defaults",
  },
  {
    id: "source-control-writing-style",
    title: "Source control writing style",
    to: "/settings/source-control",
    searchTerms: [
      "Branches, commits and pull requests",
      "repository conventions conventional commits custom instructions change descriptions request titles",
    ],
    environmentOnly: true,
  },
  {
    id: "follow-change-request-templates",
    title: "Follow pull request templates",
    to: "/settings/source-control",
    searchTerms: [
      "Branches, commits and pull requests",
      "follow change request templates repository pr pull request description structure",
    ],
    environmentOnly: true,
  },
  {
    id: "review-guides",
    title: "Review guides (beta)",
    to: "/settings/source-control",
    searchTerms: [
      "Branches, commits and pull requests",
      "pull request pr guided review guide tour beta experimental",
    ],
    environmentOnly: true,
  },
  {
    id: "review-guide-model",
    title: "Review guide model",
    to: "/settings/source-control",
    // Hidden until review guides are on, so a search lands on the switch that shows it.
    targetId: "review-guides",
    searchTerms: ["pull request pr guided review guide brief maintainer"],
    environmentOnly: true,
    scope: "project-defaults",
  },
  {
    id: "review-guide-instructions",
    title: "Review guide instructions",
    to: "/settings/source-control",
    targetId: "review-guides",
    searchTerms: ["pull request pr guided review guide preferences taste prompt custom"],
    environmentOnly: true,
    scope: "project-defaults",
  },
  {
    id: "project-actions",
    title: "Actions",
    to: "/settings/projects",
    searchTerms: [
      "commands scripts setup run dev server checkout worktree leonidas.json t3.json import",
    ],
  },
  {
    id: "environment-icon",
    title: "Computer icon",
    to: "/settings/environments",
    targetId: "connections-environment",
    searchTerms: [
      "environment icon machine glyph sidebar mac mini studio laptop desktop server cloud vm",
    ],
  },
  {
    id: "local-environment",
    advanced: true,
    title: "Run AI work here",
    to: "/settings/environments",
    searchTerms: [
      "this computer",
      "this machine local environment turn off on disable enable local server agents remote only restart",
    ],
    desktopOnly: true,
  },
  {
    id: "network-access",
    title: "Network access",
    to: "/settings/environments",
    scope: "connections",
    targetId: "connections-environment",
    searchTerms: [
      "Network and remote access",
      "expose backend remote pairing local machine interfaces host restart",
    ],
    localBackendManagementOnly: true,
  },
  {
    id: "tailscale-https",
    title: "Tailscale HTTPS",
    to: "/settings/environments",
    scope: "connections",
    targetId: "connections-environment",
    searchTerms: ["Network and remote access", "serve magicdns endpoint remote secure network"],
    desktopOnly: true,
    localBackendManagementOnly: true,
  },
  {
    id: "wsl-backend",
    title: "WSL",
    to: "/settings/environments",
    scope: "connections",
    searchTerms: [
      "wsl backend windows subsystem linux distro second server projects stop windows backend restart",
    ],
    desktopOnly: true,
    windowsOnly: true,
    localBackendManagementOnly: true,
    wslAvailableOnly: true,
  },
  {
    id: "t3-connect",
    localEnvironmentOnly: true,
    title: "Remote access",
    to: "/settings/environments",
    scope: "connections",
    targetId: "connections-environment",
    searchTerms: ["Network and remote access", "managed tunnel cloud other devices remote"],
    desktopOnly: true,
    cloudOnly: true,
  },
  {
    id: "hold-webhooks-while-offline",
    localEnvironmentOnly: true,
    title: "Keep webhook requests while offline",
    to: "/settings/environments",
    scope: "connections",
    targetId: "connections-environment",
    searchTerms: ["webhook automations offline queue mailbox t3 connect"],
    cloudOnly: true,
    managedTunnelOnly: true,
  },
  {
    id: "publish-agent-activity",
    localEnvironmentOnly: true,
    title: "Send AI activity to my phone",
    to: "/settings/environments",
    scope: "connections",
    targetId: "connections-environment",
    searchTerms: [
      "send ai activity to your phone",
      "mobile push notifications live activities cloud tunnel",
    ],
    cloudOnly: true,
  },
  {
    id: "connections-environment",
    title: "This computer",
    to: "/settings/environments",
    searchTerms: [
      "connections server backend local remote access administrative permissions scope pairing links qr code authorized clients sessions revoke endpoint",
    ],
  },
  {
    id: "remote-environments",
    title: "Computers",
    to: "/settings/environments",
    searchTerms: [
      "environments add pair backend host code ssh config agent tunnel saved t3 connect",
    ],
  },
  {
    id: "load-balancing",
    title: "Share work between computers",
    to: "/settings/environments",
    searchTerms: [
      "load balancing",
      "automatic machine environment resources cpu memory capacity preference weight shared projects",
    ],
  },
  {
    id: "github-routing",
    advanced: true,
    title: "GitHub sharing between computers",
    to: "/settings/environments",
    scope: "connections",
    searchTerms: [
      "github sharing",
      "pull request trusted environments shared credentials permissions read actions",
    ],
  },
  {
    id: "archive",
    title: "Archived chats",
    to: "/settings/system",
    scope: "project-defaults",
    searchTerms: ["archived threads restore reopen deleted history projects"],
  },
  {
    id: "greeting-name",
    title: "Your name",
    to: "/settings/general",
    searchTerms: ["greeting first name good morning"],
  },
  {
    id: "usage-sharing",
    title: "Privacy",
    to: "/settings/general",
    searchTerms: [
      "help improve leonidas anonymous usage analytics crash data leaderboard nickname",
    ],
  },
  {
    id: "artificial-analysis-key",
    advanced: true,
    title: "Artificial Analysis key",
    to: "/settings/models",
    searchTerms: ["api key benchmark model scores"],
  },
  {
    id: "voice",
    title: "Voice dictation",
    to: "/settings/snap-shot",
    searchTerms: ["groq api key scribe microphone speech shortcut mouse button"],
  },
  {
    id: "voice-throttle",
    advanced: true,
    title: "Voice limit per source",
    to: "/settings/snap-shot",
    searchTerms: ["scribe seconds throttle"],
  },
  {
    id: "task-limits",
    title: "Task limits",
    to: "/settings/system",
    searchTerms: ["open tasks per project cap aios rules"],
  },
  {
    id: "labs",
    title: "Labs",
    to: "/settings/system",
    searchTerms: ["experiments experimental beta preview features"],
  },
  {
    id: "project-chat",
    title: "Project chat",
    to: "/settings/system",
    scope: "environment-defaults",
    searchTerms: ["labs experimental one main chat per project"],
  },
  ...KEYBINDING_SEARCH_ITEMS,
  ...SOURCE_CONTROL_HOST_SEARCH_ITEMS,
] as const satisfies ReadonlyArray<SettingsSearchItem>;

export type SettingsSearchItemId = (typeof SETTINGS_SEARCH_ITEMS)[number]["id"];

const ADVANCED_SETTING_IDS: ReadonlySet<string> = new Set(
  SETTINGS_SEARCH_ITEMS.flatMap((item) => ("advanced" in item ? [item.id] : [])),
);

/** True for a row or section that sits in a folded "Advanced settings" part. */
export function isAdvancedSetting(id: string | null | undefined): boolean {
  return id != null && ADVANCED_SETTING_IDS.has(id);
}

const SEARCH_ITEMS_BY_ID = new Map(SETTINGS_SEARCH_ITEMS.map((item) => [item.id, item] as const));

const SETTINGS_CATEGORY_SCOPES: Readonly<Record<SettingsPath, SettingsSearchScope | null>> = {
  "/settings/general": null,
  "/settings/appearance": null,
  "/settings/threads": "project-defaults",
  "/settings/providers": null,
  "/settings/models": null,
  "/settings/agents": null,
  "/settings/source-control": "environment-defaults",
  "/settings/projects": "project",
  "/settings/environments": "connections",
  "/settings/snap-shot": null,
  "/settings/keybindings": null,
  "/settings/system": null,
};

export function getSettingsSearchTargetScope(targetId: string) {
  const items: readonly SettingsSearchItem[] = SETTINGS_SEARCH_ITEMS;
  const item =
    items.find((candidate) => candidate.id === targetId) ??
    items.find((candidate) => candidate.targetId === targetId);
  return item
    ? {
        title: item.title,
        scope: item.scope === undefined ? SETTINGS_CATEGORY_SCOPES[item.to] : item.scope,
        ...(item.requiresThreadAutoSettlement ? { requiresThreadAutoSettlement: true } : {}),
      }
    : null;
}

interface AutoSettlementSearchEnvironment {
  readonly environmentId: EnvironmentId;
  readonly connection: { readonly phase: EnvironmentConnectionPhase };
  readonly serverConfig: {
    readonly environment: {
      readonly capabilities: { readonly threadAutoSettlement?: boolean };
    };
  } | null;
}

export function getThreadAutoSettlementSearchAvailability(
  environments: readonly AutoSettlementSearchEnvironment[],
  scope?: Pick<ResolvedSettingsScope, "kind" | "environmentIds">,
) {
  const connected = environments.filter(
    (environment) =>
      environment.connection.phase === "connected" && environment.serverConfig !== null,
  );
  const eligibleEnvironmentIds = connected
    .filter(
      (environment) =>
        environment.serverConfig?.environment.capabilities.threadAutoSettlement === true,
    )
    .map((environment) => environment.environmentId);
  const selected = connected.filter((environment) =>
    scope?.environmentIds.includes(environment.environmentId),
  );
  return {
    eligibleEnvironmentIds,
    isTargetAvailable:
      scope !== undefined &&
      scope.kind !== "unavailable" &&
      selected.length > 0 &&
      selected.every((environment) => eligibleEnvironmentIds.includes(environment.environmentId)),
  };
}

export function isSettingsSearchScopeAvailable(
  requiredScope: SettingsSearchScope | null,
  scopeKind: ResolvedSettingsScope["kind"],
): boolean {
  switch (requiredScope) {
    case null:
    case "connections":
      return true;
    case "environment":
    case "checkout":
      return requiredScope === scopeKind;
    case "project":
      return scopeKind === "project" || scopeKind === "checkout";
    case "environment-defaults":
      return scopeKind === "environment" || scopeKind === "all";
    case "project-defaults":
      return (
        scopeKind === "environment" ||
        scopeKind === "all" ||
        scopeKind === "project" ||
        scopeKind === "checkout"
      );
  }
}

function settingsScopeKindFromSearch(search: SettingsScopeSearch): ResolvedSettingsScope["kind"] {
  const target = validateSettingsScopeSearch({ ...search });
  if (target.checkout && !target.project) return "unavailable";
  if (target.project) return target.checkout ? "checkout" : "project";
  return target.machine ? "environment" : "all";
}

export function isSettingsOverviewVisible(search: SettingsScopeSearch): boolean {
  const kind = settingsScopeKindFromSearch(search);
  return kind === "project" || kind === "checkout";
}

export function searchableSetting(id: SettingsSearchItemId): {
  readonly id: string;
  readonly title: string;
} {
  const { id: anchorId, title } = SEARCH_ITEMS_BY_ID.get(id)!;
  return { id: anchorId, title };
}

export function filterAvailableSettingsSearchItems(
  availability: SettingsSearchAvailability,
): ReadonlyArray<SettingsSearchItem> {
  const items: ReadonlyArray<SettingsSearchItem> = SETTINGS_SEARCH_ITEMS;
  return items.filter(
    (item) =>
      availability.hiddenPaths?.has(item.to) !== true &&
      (!item.cloudOnly || availability.hasCloudPublicConfig) &&
      (!item.environmentOnly || availability.hasEnvironment) &&
      (!item.providerSettingsOnly || availability.hasProviderSettingsEnvironment) &&
      (!item.macProviderSettingsOnly || availability.hasMacProviderSettingsEnvironment) &&
      (!item.localBackendManagementOnly || availability.canManageLocalBackend) &&
      (!item.localEnvironmentOnly || !availability.localEnvironmentDisabled) &&
      (!item.wslAvailableOnly || availability.isWslSettingsRowVisible) &&
      (!item.requiresThreadAutoSettlement || availability.hasThreadAutoSettlement) &&
      (!item.managedTunnelOnly || availability.managedTunnelActive === true),
  );
}

export function searchSettings(
  query: string,
  items: ReadonlyArray<SettingsSearchItem> = SETTINGS_SEARCH_ITEMS,
): ReadonlyArray<SettingsSearchItem> {
  const normalizedQuery = normalizeSearchText(query);
  if (normalizedQuery.length === 0) return [];
  const queryTokens = normalizedQuery.split(" ");
  const platform = typeof navigator === "undefined" ? "" : navigator.platform;

  return items
    .flatMap((item, index) => {
      if (!isElectron && item.desktopOnly === true) return [];
      if (item.releaseChannelOnly && !isElectron && HOSTED_APP_CHANNEL === null) return [];
      if (item.macOnly && !isMacPlatform(platform)) return [];
      if (item.windowsOnly && !isWindowsPlatform(platform)) return [];

      const title = normalizeSearchText(item.title);
      const fields = [
        title,
        normalizeSearchText(SETTINGS_SECTION_LABELS[item.to]),
        ...(item.searchTerms ?? []).map(normalizeSearchText),
      ];
      if (!queryTokens.every((token) => fields.some((field) => field.includes(token)))) return [];

      const exactPhraseField = fields.findIndex((field) => field.includes(normalizedQuery));
      const rank =
        title === normalizedQuery
          ? 5
          : title.startsWith(normalizedQuery)
            ? 4
            : title.includes(normalizedQuery)
              ? 3
              : queryTokens.every((token) => title.includes(token))
                ? 2
                : exactPhraseField >= 0
                  ? 1
                  : 0;
      return [{ item, index, rank }];
    })
    .toSorted(
      (left, right) =>
        Number(left.item.secondary ?? false) - Number(right.item.secondary ?? false) ||
        right.rank - left.rank ||
        left.index - right.index,
    )
    .map(({ item }) => item);
}
