import "../../index.css";
import { useState, type ComponentProps, type ReactNode } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Link: ({ to, children, ...props }: { to: string; children?: ReactNode }) => (
    <a href={`#${to}`} {...props}>
      {children}
    </a>
  ),
  useLocation: () => "/memory",
  useParams: () => null,
}));
vi.mock("~/teach/GuideTip", () => ({
  GuideTip: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../twoState/useTwoStateData", () => ({ useTwoStateCounts: () => ({ needsYou: 3 }) }));
vi.mock("../twoState/useColumnTabs", async () => {
  const { columnTabs, DEFAULT_COLUMN_PINS, railItems } = await import("../twoState/railItems");
  const { main } = railItems({ business: false, builder: true, scribe: true });
  return {
    useColumnTabs: () => {
      const [pins, setPins] = useState(DEFAULT_COLUMN_PINS);
      return {
        tabs: main.filter((item) => item.id !== "chat"),
        ...columnTabs(main, pins),
        togglePin: (id: string, on: boolean) =>
          setPins(on ? [...pins, id] : pins.filter((pin) => pin !== id)),
      };
    },
  };
});

import { ColumnNav } from "./ColumnNav";

const nav = (over: Partial<ComponentProps<typeof ColumnNav>> = {}) => (
  <div style={{ width: 248 }}>
    <ColumnNav
      phone={false}
      newChatLabel="New chat"
      newChatDisabled={false}
      onNewChat={() => {}}
      onNewProject={() => {}}
      {...over}
    />
  </div>
);
const rows = () =>
  [...document.querySelectorAll("[data-slot=menu-trigger], a, button")].map((row) =>
    (row.getAttribute("aria-label") ?? row.textContent ?? "").trim(),
  );

describe("ColumnNav", () => {
  it("keeps the settled order, with the count on Notifications alone", async () => {
    await page.viewport(1366, 768);
    await using _screen = await render(nav());
    expect(rows()).toEqual([
      "New chat",
      "New project",
      "Command Center",
      "Notifications, 3 need you",
      "Tasks",
      "More",
    ]);
  });

  it("opens More by key, walks its tabs and gives the focus back", async () => {
    await page.viewport(1366, 768);
    await using _screen = await render(nav());
    const more = page.getByRole("button", { name: "More" });
    (more.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    const today = page.getByRole("menuitem", { name: "Today" });
    await expect.element(today).toBeVisible();
    await expect.element(page.getByRole("menuitem", { name: "Developer" })).toBeVisible();
    expect(page.getByRole("menuitem", { name: "Tasks" }).query()).toBeNull();
    // The open page is behind More, so More and the row in the card say where the user is.
    await expect
      .element(page.getByRole("menuitem", { name: "Memory" }))
      .toHaveAttribute("aria-current", "page");
    await expect.element(today).toHaveAttribute("data-highlighted");
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(document.activeElement).toBe(more.element()));
  });

  it("moves a tab out of More when the user pins it", async () => {
    await page.viewport(1366, 768);
    await using _screen = await render(nav());
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Change pinned tabs" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Mail" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Tasks" }).click();
    await expect.element(page.getByRole("menuitem", { name: "Tasks" })).toBeVisible();
    expect(page.getByRole("menuitem", { name: "Mail" }).query()).toBeNull();
    await userEvent.keyboard("{Escape}");
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() =>
      expect(rows()).toEqual([
        "New chat",
        "New project",
        "Command Center",
        "Notifications, 3 need you",
        "Mail",
        "More",
      ]),
    );
  });

  it("leaves the tabs of the bottom bar out of the phone menu, and closes it", async () => {
    await page.viewport(390, 844);
    const onLeave = vi.fn();
    const onNewProject = vi.fn();
    await using _screen = await render(nav({ phone: true, onLeave, onNewProject }));
    expect(rows()).toEqual(["New chat", "New project", "More"]);
    const row = page.getByRole("button", { name: "New project" });
    expect(row.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await row.click();
    expect(onLeave).toHaveBeenCalledOnce();
    expect(onNewProject).toHaveBeenCalledOnce();
  });
});
