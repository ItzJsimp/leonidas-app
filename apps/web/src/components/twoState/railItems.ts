import { guideFor, tabTooltip } from "../../teach/guides";

export type RailTo =
  | "/trading/dashboard"
  | "/trading/journal"
  | "/trading/accounts"
  | "/trading/risk"
  | "/trading/money"
  | "/trading/crew"
  | "/trading/library"
  | "/command-center"
  | "/"
  | "/scribe"
  | "/meetings"
  | "/inbox"
  | "/mail"
  | "/today"
  | "/tasks"
  | "/projects"
  | "/memory"
  | "/library"
  | "/words"
  | "/marketing"
  | "/content"
  | "/images"
  | "/files"
  | "/automations"
  | "/subagents"
  | "/team"
  | "/developer"
  | "/usage"
  | "/settings";

/** The flat rail groups, in order (DESIGN.md "Rail groups"). */
export type RailGroup =
  | "home"
  | "work"
  | "brain"
  | "create"
  | "business"
  | "builder"
  | "trade"
  | "learn"
  | "crew";

export const RAIL_GROUP_LABELS: Readonly<Record<RailGroup, string>> = {
  home: "Main",
  work: "Work",
  brain: "Brain",
  create: "Create",
  business: "Business",
  builder: "Builder",
  trade: "Trade",
  learn: "Learn",
  crew: "Crew",
};

export interface RailItem {
  readonly id: string;
  readonly group: RailGroup;
  readonly label: string;
  /** A shorter name for the label under the icon, when the full name does not fit. */
  readonly short?: string;
  /** The name, a colon, and one plain line of what the icon opens. */
  readonly tooltip: string;
  readonly to: RailTo;
  /** Other pages that belong to this icon; each matches itself and the pages under it. */
  readonly alsoActiveOn?: readonly string[];
}

const item = (
  group: RailGroup,
  id: string,
  label: string,
  to: RailTo,
  alsoActiveOn?: readonly string[],
): RailItem => ({
  group,
  id,
  label,
  to,
  // The words live in the guide record (teach/guides.ts), once.
  tooltip: tabTooltip(label, guideFor(id)?.line ?? ""),
  ...(alsoActiveOn ? { alsoActiveOn } : {}),
});

const under = (pathname: string, base: string) =>
  pathname === base || pathname.startsWith(`${base}/`);

/** Business tabs (Marketing, Content, Team) show for a business workspace or one switch each. */
const MAIN: readonly RailItem[] = [
  // The first group holds the two main tabs: Chat first, then Command Center (Jake, 2026-11-18).
  { ...item("home", "chat", "Leonidas Chat", "/"), short: "Chat" },
  item("home", "command-center", "Command Center", "/command-center"),
  item("work", "today", "Today", "/today"),
  item("work", "inbox", "Notifications", "/inbox"),
  item("work", "mail", "Mail", "/mail"),
  item("work", "tasks", "Tasks", "/tasks"),
  item("work", "projects", "Projects", "/projects"),
  item("brain", "memory", "Memory", "/memory", ["/brain"]),
  item("brain", "library", "Skills", "/library"),
  item("brain", "subagents", "Agents", "/subagents"),
  item("brain", "automations", "Automations", "/automations", ["/system-care"]),
  item("brain", "words", "Words", "/words"),
  item("create", "scribe", "Scribe", "/scribe"),
  item("create", "meetings", "Meetings", "/meetings"),
  item("create", "images", "Images", "/images"),
  item("create", "files", "Attachments", "/files"),
  item("business", "content", "Marketing", "/marketing"),
  item("business", "deals", "Content", "/content"),
  item("business", "team", "Team", "/team"),
  item("builder", "developer", "Developer", "/developer", ["/git", "/pull-requests"]),
];
const BOTTOM: readonly RailItem[] = [
  item("home", "usage", "Usage", "/usage"),
  item("home", "settings", "Settings", "/settings"),
];

const TRADING_ONLY: readonly RailItem[] = [
  item("trade", "trading-dashboard", "Dashboard", "/trading/dashboard"),
  item("trade", "trading-journal", "Journal", "/trading/journal"),
  item("trade", "trading-accounts", "Accounts", "/trading/accounts"),
  item("trade", "trading-risk", "Risk", "/trading/risk"),
  item("trade", "trading-money", "Money", "/trading/money"),
  item("crew", "trading-crew", "Crew", "/trading/crew"),
];
/** The Trading Library: the course, pages and cards of the linked pack, and saved resources. */
const TRADING_LIBRARY = item("learn", "trading-library", "Library", "/trading/library");
const regroup = (id: string, group: RailGroup): RailItem => ({
  ...MAIN.find((entry) => entry.id === id)!,
  group,
});
/** A Trading workspace shows its own tabs and none of the personal ones. */
const TRADING: readonly RailItem[] = [
  ...TRADING_ONLY.slice(0, 5),
  TRADING_LIBRARY,
  regroup("chat", "learn"),
  ...TRADING_ONLY.slice(5),
];

/** Headings that start closed: a new person needs them least. */
const CLOSED_GROUPS: ReadonlySet<RailGroup> = new Set(["brain", "business", "builder"]);
export const isRailGroupOpen = (group: RailGroup, saved: boolean | undefined) =>
  saved ?? !CLOSED_GROUPS.has(group);

/** The tabs split into their groups, in rail order. */
export function railSections(
  items: readonly RailItem[],
): readonly { readonly group: RailGroup; readonly items: readonly RailItem[] }[] {
  const sections: { group: RailGroup; items: RailItem[] }[] = [];
  for (const entry of items) {
    const last = sections.at(-1);
    if (last?.group === entry.group) last.items.push(entry);
    else sections.push({ group: entry.group, items: [entry] });
  }
  return sections;
}

/** The rail icons, grouped in order. Marketing, Content and Team show for a business workspace and Developer for a builder. */
export function railItems(input: {
  readonly business: boolean;
  readonly builder: boolean;
  /** Business tab ids this person chose to show in a personal workspace. */
  readonly showAnyway?: readonly string[];
  /** The Scribe engine runs on Windows only. The server host decides, not this browser. */
  readonly scribe: boolean;
  /** A Trading workspace: its own rail replaces the personal one. */
  readonly trading?: boolean;
  /** Tab ids pinned into the chat panel. A pinned tab stays on the rail too. Chat cannot be pinned. */
  readonly pinned?: readonly string[];
}): { main: readonly RailItem[]; bottom: readonly RailItem[]; pinned: readonly RailItem[] } {
  if (input.trading) return { main: TRADING, bottom: BOTTOM, pinned: [] };
  const shows = (id: string) => input.business || input.showAnyway?.includes(id) === true;
  const visible = MAIN.filter(
    (entry) =>
      (input.scribe || (entry.id !== "scribe" && entry.id !== "meetings")) &&
      (entry.group !== "business" || shows(entry.id)) &&
      (entry.group !== "builder" || input.builder),
  );
  return {
    main: visible,
    bottom: BOTTOM,
    // In pin order, so the panel lists them as the person added them.
    pinned: (input.pinned ?? [])
      .filter((id) => id !== "chat")
      .flatMap((id) => visible.filter((entry) => entry.id === id)),
  };
}

/** Pinned under New chat until the person changes them: what you check while a chat runs (Jake, 2026-11-18). */
export const DEFAULT_PINS: readonly string[] = ["tasks", "projects", "subagents"];

/** Tabs a person may pin into the chat panel: every visible rail tab except Chat itself. */
export function pinnableItems(input: Parameters<typeof railItems>[0]): readonly RailItem[] {
  if (input.trading) return [];
  return railItems(input).main.filter((entry) => entry.id !== "chat");
}

/** Pinned in the main column until the person changes them (Jake, 2026-12-26). */
export const DEFAULT_COLUMN_PINS: readonly string[] = ["command-center", "inbox", "tasks"];

/**
 * The tabs of the one-column window: the pinned ones, and every other one for the More card. Chat is
 * in neither, because New chat and the lists below the tabs are the chat.
 */
export function columnTabs(
  main: readonly RailItem[],
  pins: readonly string[],
): { readonly pinned: readonly RailItem[]; readonly more: readonly RailItem[] } {
  const tabs = main.filter((entry) => entry.id !== "chat");
  return {
    pinned: tabs.filter((entry) => pins.includes(entry.id)),
    more: tabs.filter((entry) => !pins.includes(entry.id)),
  };
}

/** The icon that shows as the current page. Every chat page belongs to the Chat icon. */
export function activeRailId(pathname: string, onChat: boolean): string | null {
  if (onChat || pathname === "/") return "chat";
  const all = railItems({ business: true, builder: true, scribe: true });
  const match = [...TRADING_ONLY, TRADING_LIBRARY, ...all.main, ...all.bottom].find(
    (entry) =>
      (entry.to !== "/" && under(pathname, entry.to)) ||
      entry.alsoActiveOn?.some((base) => under(pathname, base)) === true,
  );
  return match?.id ?? null;
}

/** What the polite live region says when the Inbox count changes. Empty on the first load. */
export function badgeAnnouncement(previous: number | null, next: number | null): string {
  if (previous === null || next === null || previous === next) return "";
  return needsYouLine(next);
}

/** "Nothing needs you" or "N need you", in correct grammar. */
export function needsYouLine(count: number): string {
  if (count <= 0) return "Nothing needs you";
  return `${count} ${count === 1 ? "needs" : "need"} you`;
}

/** A rail link's name: the page, plus how many need you when its badge shows. */
export function railLinkLabel(label: string, badge: number): string {
  if (badge <= 0) return label;
  return `${label}, ${badge} ${badge === 1 ? "needs" : "need"} you`;
}
