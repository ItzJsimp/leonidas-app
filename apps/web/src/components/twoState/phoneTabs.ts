import type { RailTo } from "./railItems";

/** The phone's bottom tabs. Everything else lives in the menu drawer. */
export const PHONE_TABS: ReadonlyArray<{
  readonly id: "chat" | "command-center" | "tasks" | "inbox";
  readonly label: string;
  readonly to: RailTo;
}> = [
  { id: "chat", label: "Chat", to: "/" },
  { id: "command-center", label: "Command Center", to: "/command-center" },
  { id: "tasks", label: "Tasks", to: "/tasks" },
  { id: "inbox", label: "Notifications", to: "/inbox" },
];

/** The tab to light up, or "none" on a page that has no tab of its own. */
export function phoneActiveTab(current: string | null): string {
  return PHONE_TABS.some((tab) => tab.id === current) ? (current as string) : "none";
}
