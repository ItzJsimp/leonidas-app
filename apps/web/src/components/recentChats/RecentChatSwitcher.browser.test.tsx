import "../../index.css";
import { DEFAULT_RESOLVED_KEYBINDINGS } from "@t3tools/shared/keybindings";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { act, render } from "../../../test/render";

const chat = (id: string, minute: number) => ({
  environmentId: "local",
  id,
  title: `Chat ${id}`,
  projectId: null,
  archivedAt: null,
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  runtime: null,
  latestRun: null,
  updatedAt: `2026-12-26T10:0${minute}:00.000Z`,
  createdAt: `2026-12-26T10:0${minute}:00.000Z`,
  latestUserMessageAt: `2026-12-26T10:0${minute}:00.000Z`,
});
const CHATS = [chat("a", 1), chat("b", 2), chat("c", 3)];

vi.mock("~/env", async (original) => ({ ...(await original<object>()), isElectron: true }));
vi.mock("@effect/atom-react", async (original) => ({
  ...(await original<object>()),
  useAtomValue: () => DEFAULT_RESOLVED_KEYBINDINGS,
}));
vi.mock("~/rpc/atomRegistry", async (original) => ({
  ...(await original<object>()),
  appAtomRegistry: { get: () => CHATS },
}));
vi.mock("~/state/entities", async (original) => ({
  ...(await original<object>()),
  useProject: () => null,
  useQuietThreadShell: (ref: { threadId: string } | null) =>
    CHATS.find((item) => item.id === ref?.threadId) ?? null,
}));
const route = vi.hoisted(() => ({ threadId: "a" }));
vi.mock("~/hooks/useThreadRouteTarget", async (original) => ({
  ...(await original<object>()),
  useThreadRouteRef: () => ({ environmentId: "local", threadId: route.threadId }),
}));

import { RecentChatSwitcher } from "./RecentChatSwitcher";

const key = (type: "keydown" | "keyup", name: string, init: KeyboardEventInit = {}) =>
  act(() => {
    document.body.dispatchEvent(
      new KeyboardEvent(type, { key: name, bubbles: true, cancelable: true, ...init }),
    );
  });
const tab = (shiftKey = false) => key("keydown", "Tab", { ctrlKey: true, shiftKey });
const release = () => key("keyup", "Control");
const list = page.getByRole("listbox", { name: "Recent chats" });

describe("RecentChatSwitcher", () => {
  async function open() {
    await page.viewport(1280, 800);
    // The user went from chat b to chat a.
    route.threadId = "b";
    const screen = await render(<RecentChatSwitcher />, { router: "/local/a" });
    route.threadId = "a";
    await screen.rerender(<RecentChatSwitcher />);
    const navigate = vi.spyOn(screen.router!, "navigate").mockResolvedValue(undefined as never);
    return { screen, navigate };
  }
  const opened = (navigate: { mock: { calls: unknown[][] } }) =>
    navigate.mock.calls.map(([to]) => (to as { params: { threadId: string } }).params.threadId);

  it("goes back to the last chat on a tap, with no list on screen", async () => {
    const { screen, navigate } = await open();
    await using _screen = screen;
    await tab();
    expect(list.elements()).toHaveLength(0);
    await release();
    expect(opened(navigate)).toEqual(["b"]);
  });

  it("shows the list on a hold and opens the chosen chat on release", async () => {
    const { screen, navigate } = await open();
    await using _screen = screen;
    await tab();
    await expect.element(list).toBeVisible();
    await expect
      .element(page.getByRole("option", { selected: true, name: "Chat b" }))
      .toBeVisible();
    await tab();
    await expect
      .element(page.getByRole("option", { selected: true, name: "Chat c" }))
      .toBeVisible();
    await release();
    expect(opened(navigate)).toEqual(["c"]);
    expect(list.elements()).toHaveLength(0);
  });

  it("closes with Escape and opens nothing", async () => {
    const { screen, navigate } = await open();
    await using _screen = screen;
    await tab();
    await tab();
    await key("keydown", "Escape", { ctrlKey: true });
    await release();
    expect(navigate).not.toHaveBeenCalled();
    expect(list.elements()).toHaveLength(0);
  });
});
