import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

vi.mock("~/env", () => ({ isElectron: true }));
vi.mock("~/components/Sidebar", () => ({ default: () => <div role="button">A chat</div> }));
vi.mock("~/components/sidebar/SidebarUpdatePill", () => ({ SidebarUpdatePill: () => null }));
vi.mock("~/components/ui/sidebar", () => ({
  Sidebar: (props: { children: React.ReactNode }) => <div>{props.children}</div>,
  SidebarMenu: () => null,
}));
vi.mock("./AppRail", () => ({ NeedsYouAnnouncer: () => null }));
vi.mock("./ColumnTop", () => ({ ColumnTop: () => null, ShowColumnButton: () => null }));
vi.mock("./ProfileMenu", () => ({ ProfileMenu: () => null }));
vi.mock("./RailResizer", () => ({ RailResizer: () => null }));
vi.mock("./useTwoStateData", () => ({ useTwoStateCounts: () => ({ needsYou: 0 }) }));

import { MainColumn } from "./MainColumn";

describe("MainColumn", () => {
  // A chat row is not a <button>, so a window drag area around it takes its clicks in the app.
  it("puts no window drag area around the chat list", () => {
    const html = renderToStaticMarkup(<MainColumn />);
    expect(html).toContain("A chat");
    expect(html).not.toContain("drag-region");
  });
});
