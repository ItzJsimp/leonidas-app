import { describe, expect, it } from "vite-plus/test";

import {
  activeRailId,
  badgeAnnouncement,
  columnTabs,
  DEFAULT_COLUMN_PINS,
  DEFAULT_PINS,
  pinnableItems,
  railItems,
  railLinkLabel,
} from "./railItems";

const ids = (items: ReadonlyArray<{ readonly id: string }>) => items.map((item) => item.id);

// Jake's flat groups (2026-11-18): Home (Chat, Command Center), Work, Brain, Create.
const BASE = [
  "chat",
  "command-center",
  "today",
  "inbox",
  "mail",
  "tasks",
  "projects",
  "memory",
  "library",
  "subagents",
  "automations",
  "words",
  "scribe",
  "meetings",
  "images",
  "files",
];
// A business workspace adds its own group after Create: Marketing, Content, Team.
const BUSINESS = ["content", "deals", "team"];
const withBusiness = (base: string[]) => [...base, ...BUSINESS.slice(0, 2)];

describe("railItems", () => {
  it("hides Marketing, Content, Team and Developer in a personal workspace without builder mode", () => {
    const { main } = railItems({ business: false, builder: false, scribe: true });
    expect(ids(main)).toEqual(BASE);
  });

  it("shows Marketing, Content and Team in a business workspace", () => {
    const { main } = railItems({ business: true, builder: false, scribe: true });
    expect(ids(main)).toEqual([...withBusiness(BASE), "team"]);
  });

  it("shows Developer only with builder mode on", () => {
    const on = railItems({ business: false, builder: true, scribe: true }).main;
    const off = railItems({ business: false, builder: false, scribe: true }).main;
    expect(ids(on)).toEqual([...BASE, "developer"]);
    expect(ids(off)).not.toContain("developer");
  });

  it("shows everything, Team before Developer, for business with builder mode", () => {
    const { main } = railItems({ business: true, builder: true, scribe: true });
    expect(ids(main)).toEqual([...withBusiness(BASE), "team", "developer"]);
    expect(main).toHaveLength(20);
  });

  it("brings back only the tabs chosen with show-anyway in a personal workspace", () => {
    const one = railItems({ business: false, builder: false, showAnyway: ["deals"], scribe: true });
    expect(ids(one.main)).toEqual([...BASE, "deals"]);
    const all = railItems({
      business: false,
      builder: false,
      showAnyway: ["content", "deals", "team"],
      scribe: true,
    });
    expect(ids(all.main)).toEqual([...withBusiness(BASE), "team"]);
  });

  it("does not let show-anyway turn on Developer", () => {
    const { main } = railItems({
      business: false,
      builder: false,
      showAnyway: ["developer"],
      scribe: true,
    });
    expect(ids(main)).not.toContain("developer");
  });

  it("hides the Scribe and Meetings icons when the server is not Windows", () => {
    const { main } = railItems({ business: true, builder: true, scribe: false });
    expect(ids(main)).toEqual(
      withBusiness(BASE.filter((id) => id !== "scribe" && id !== "meetings")).concat(
        "team",
        "developer",
      ),
    );
  });

  it("keeps each group together, in the order Home, Work, Brain, Create, Business, Builder", () => {
    const { main } = railItems({ business: true, builder: true, scribe: true });
    const groups = main.map((item) => item.group).filter((g, i, all) => g !== all[i - 1]);
    expect(groups).toEqual(["home", "work", "brain", "create", "business", "builder"]);
  });

  it("puts Chat and Command Center alone in the first section, then Today, Mail, Tasks and Projects", () => {
    const { main } = railItems({ business: false, builder: false, scribe: true });
    const section = (group: string) => ids(main.filter((item) => item.group === group));
    expect(section("home")).toEqual(["chat", "command-center"]);
    expect(section("work")).toEqual(["today", "inbox", "mail", "tasks", "projects"]);
  });

  it("always has Usage then Settings at the bottom", () => {
    for (const business of [false, true]) {
      for (const builder of [false, true]) {
        expect(ids(railItems({ business, builder, scribe: true }).bottom)).toEqual([
          "usage",
          "settings",
        ]);
      }
    }
  });

  it("points each icon at its page and gives a plain tooltip", () => {
    const { main, bottom } = railItems({ business: true, builder: true, scribe: true });
    expect(main.find((item) => item.id === "inbox")).toMatchObject({
      to: "/inbox",
      tooltip: "Notifications: what needs you and what finished",
    });
    expect(main.find((item) => item.id === "chat")).toMatchObject({
      label: "Leonidas Chat",
      tooltip: "Leonidas Chat: talk with Leonidas and run agents",
    });
    expect(main.find((item) => item.id === "content")).toMatchObject({
      to: "/marketing",
      label: "Marketing",
      tooltip: "Marketing: posts and campaigns",
    });
    expect(main.find((item) => item.id === "deals")).toMatchObject({
      to: "/content",
      label: "Content",
      tooltip: "Content: deals, scripts and what to film",
    });
    expect(bottom.map((item) => item.to)).toEqual(["/usage", "/settings"]);
    expect(main.find((item) => item.id === "developer")?.alsoActiveOn).toEqual([
      "/git",
      "/pull-requests",
    ]);
    // Jake named the chat item "Leonidas Chat" (2026-11-05). Other items stay plain.
    for (const item of [...main, ...bottom]) {
      const text = `${item.label}${item.tooltip}`;
      expect(text).not.toMatch(/—|\bcode\b|MCP|worktree|T3/i);
    }
  });
});

describe("activeRailId", () => {
  it("marks the icon for the open page", () => {
    expect(activeRailId("/inbox", false)).toBe("inbox");
    expect(activeRailId("/settings/general", false)).toBe("settings");
    expect(activeRailId("/marketing", false)).toBe("content");
    expect(activeRailId("/content", false)).toBe("deals");
  });
  it("marks Chat for the index page and for any chat", () => {
    expect(activeRailId("/", false)).toBe("chat");
    expect(activeRailId("/env/thread", true)).toBe("chat");
  });
  it("marks nothing for a page the rail does not list", () => {
    expect(activeRailId("/pair", false)).toBeNull();
  });
  it("marks Memory on the brain map page", () => {
    expect(activeRailId("/brain", false)).toBe("memory");
    expect(activeRailId("/brain/x", false)).toBe("memory");
  });
  it("marks Developer on the Git and pull request pages", () => {
    expect(activeRailId("/git", false)).toBe("developer");
    expect(activeRailId("/pull-requests", false)).toBe("developer");
    expect(activeRailId("/developer", false)).toBe("developer");
  });
  it("marks Settings on This PC and on every settings page", () => {
    expect(activeRailId("/system-care", false)).toBe("automations");
    expect(activeRailId("/automations", false)).toBe("automations");
    expect(activeRailId("/settings/appearance", false)).toBe("settings");
    expect(activeRailId("/settings/open-source-licenses", false)).toBe("settings");
  });
  it("matches whole path parts only, never a longer name", () => {
    expect(activeRailId("/gitlab", false)).toBeNull();
    expect(activeRailId("/brainstorm", false)).toBeNull();
    expect(activeRailId("/system-carefree", false)).toBeNull();
  });
});

describe("badgeAnnouncement", () => {
  it("says nothing on the first load or when the count did not change", () => {
    expect(badgeAnnouncement(null, 3)).toBe("");
    expect(badgeAnnouncement(null, null)).toBe("");
    expect(badgeAnnouncement(3, 3)).toBe("");
    expect(badgeAnnouncement(3, null)).toBe("");
  });
  it("says the new count after a change", () => {
    expect(badgeAnnouncement(3, 4)).toBe("4 need you");
    expect(badgeAnnouncement(0, 1)).toBe("1 needs you");
    expect(badgeAnnouncement(2, 0)).toBe("Nothing needs you");
  });
});

describe("railLinkLabel", () => {
  it("names the page and, with a badge, how many need you in correct grammar", () => {
    expect(railLinkLabel("Inbox", 0)).toBe("Inbox");
    expect(railLinkLabel("Inbox", 1)).toBe("Inbox, 1 needs you");
    expect(railLinkLabel("Inbox", 3)).toBe("Inbox, 3 need you");
  });
});

describe("railItems in a Trading workspace", () => {
  const trading = railItems({ business: false, builder: true, scribe: true, trading: true });

  it("shows only the Trading tabs, grouped Trade, Learn and Crew", () => {
    expect(ids(trading.main)).toEqual([
      "trading-dashboard",
      "trading-journal",
      "trading-accounts",
      "trading-risk",
      "trading-money",
      "trading-library",
      "chat",
      "trading-crew",
    ]);
    expect(trading.main.map((item) => item.group).filter((g, i, all) => g !== all[i - 1])).toEqual([
      "trade",
      "learn",
      "crew",
    ]);
    expect(ids(trading.bottom)).toEqual(["usage", "settings"]);
  });

  it("hides the personal tabs", () => {
    for (const id of ["command-center", "today", "tasks"]) {
      expect(ids(trading.main)).not.toContain(id);
    }
  });

  it("keeps the rail of every other workspace exactly as it was", () => {
    const personal = railItems({ business: false, builder: false, scribe: true });
    expect(ids(personal.main)).toEqual(BASE);
    expect(personal).toEqual(
      railItems({ business: false, builder: false, scribe: true, trading: false }),
    );
    for (const entry of personal.main) expect(entry.id).not.toMatch(/^trading-/);
  });

  it("marks the Trading icon for a Trading page", () => {
    expect(activeRailId("/trading/money", false)).toBe("trading-money");
  });

  it("points the Learn Library item at the Trading Library, not the personal one", () => {
    const library = trading.main.find((item) => item.id === "trading-library");
    expect(library?.to).toBe("/trading/library");
    expect(library?.group).toBe("learn");
    expect(activeRailId("/trading/library", false)).toBe("trading-library");
    expect(activeRailId("/library", false)).toBe("library");
  });
});

describe("chat panel pins", () => {
  const personal = { business: false, builder: false, scribe: true };

  it("lists a pinned tab for the panel, in pin order, and keeps it on the rail", () => {
    const { main, pinned } = railItems({ ...personal, pinned: ["projects", "inbox"] });
    expect(ids(pinned)).toEqual(["projects", "inbox"]);
    expect(ids(main)).toEqual(BASE);
  });

  it("pins Notifications, Tasks, Projects and Agents by default, all of them on the rail", () => {
    expect(DEFAULT_PINS).toEqual(["tasks", "projects", "subagents"]);
    const { main, pinned } = railItems({ ...personal, pinned: DEFAULT_PINS });
    expect(ids(pinned)).toEqual(DEFAULT_PINS);
    for (const id of DEFAULT_PINS) expect(ids(main)).toContain(id);
  });

  it("never pins Chat, and ignores tabs this workspace does not show", () => {
    const { main, pinned } = railItems({ ...personal, pinned: ["chat", "team", "developer"] });
    expect(pinned).toEqual([]);
    expect(ids(main)).toContain("chat");
  });

  it("offers every visible tab except Chat, pinned or not, and none in a Trading workspace", () => {
    const offered = ids(pinnableItems({ ...personal, pinned: ["inbox"] }));
    expect(offered).toContain("inbox");
    expect(offered).toContain("projects");
    expect(offered).not.toContain("chat");
    expect(pinnableItems({ ...personal, trading: true })).toEqual([]);
  });

  it("gives the long names a short label for under the icon", () => {
    const { main } = railItems(personal);
    const short = (id: string) => main.find((item) => item.id === id)?.short;
    expect([short("command-center"), short("chat"), short("inbox")]).toEqual([
      undefined,
      "Chat",
      undefined,
    ]);
  });
});

describe("columnTabs", () => {
  const all = { business: true, builder: true, scribe: true };

  it("pins Command Center, Notifications and Tasks at first", () => {
    const { pinned } = columnTabs(railItems(all).main, DEFAULT_COLUMN_PINS);
    expect(pinned.map((item) => item.label)).toEqual(["Command Center", "Notifications", "Tasks"]);
  });

  it.each([
    ["personal", { business: false, builder: false, scribe: true }],
    ["business and builder", all],
    ["trading", { ...all, trading: true }],
  ])("lists every tab that is not pinned in More, in a %s workspace", (_name, input) => {
    const { main } = railItems(input);
    const tabs = ids(main).filter((id) => id !== "chat");
    for (const pins of [DEFAULT_COLUMN_PINS, [], ["projects", "trading-risk"], tabs]) {
      const { pinned, more } = columnTabs(main, pins);
      expect(ids(more)).toEqual(tabs.filter((id) => !pins.includes(id)));
      expect([...ids(pinned), ...ids(more)].toSorted()).toEqual(tabs.toSorted());
    }
  });

  it("ignores a pin whose tab this workspace does not have", () => {
    const { main } = railItems({ business: false, builder: false, scribe: false });
    expect(ids(columnTabs(main, ["scribe", "developer", "tasks"]).pinned)).toEqual(["tasks"]);
  });
});
