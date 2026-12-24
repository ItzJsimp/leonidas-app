import "~/index.css";

import { EnvironmentId, ThreadId, type ScopedThreadRef } from "@t3tools/contracts";
import { formatThreadLink } from "@t3tools/shared/threadLinks";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../../test/render";

const state = vi.hoisted(() => ({
  projectChat: true,
  navigate: vi.fn(),
  asked: [] as string[][],
}));

const TITLES: Record<string, string> = {
  a: "Fix the settings page title",
  b: "Measure usage page load",
  c: "Read the query plans",
};
const shell = (id: string) =>
  TITLES[id] === undefined
    ? null
    : {
        id,
        environmentId: "env",
        projectId: "project",
        title: TITLES[id],
        modelSelection: {
          instanceId: "claude",
          model: "claude-opus-5-6",
          options: [{ id: "effort", value: "medium" }],
        },
        runtime: { status: id === "a" ? "running" : "completed" },
        hasPendingApprovals: id === "b",
        hasPendingUserInput: false,
        pullRequests: [],
      };

vi.mock(import("@tanstack/react-router"), async (original) => ({
  ...(await original()),
  useNavigate: (() => state.navigate) as never,
  Link: (({ to: _to, params, ...props }: { to: string; params: { threadId: string } }) => (
    <a {...props} href={`#${params.threadId}`} />
  )) as never,
}));
vi.mock(import("~/state/entities"), async (original) => ({
  ...(await original()),
  useEnvironmentThreadRefs: (() =>
    ["main", ...Object.keys(TITLES)].map((threadId) => ({
      environmentId: "env",
      threadId,
    }))) as never,
  useThreadRefs: (() => []) as never,
  useProject: (() => null) as never,
  useThreadShell: ((ref: ScopedThreadRef | null) => ref && shell(ref.threadId)) as never,
  useQuietThreadShell: ((ref: ScopedThreadRef) => shell(ref.threadId)) as never,
}));
vi.mock(import("./useProjectChat"), async (original) => ({
  ...(await original()),
  useIsProjectChat: () => state.projectChat,
}));
vi.mock("~/state/threadCosts", () => ({
  useRefreshOnChange: () => {},
  useThreadCosts: (_env: unknown, ids: string[]) => {
    state.asked.push(ids);
    return {
      result: null,
      costOf: () => ({ withHelpers: { usd: 0.53, partial: false } }),
      refresh: () => {},
    };
  },
}));

import { MarkdownThreadLink } from "../chat/MarkdownThreadLink";
import { ThreadsMarker } from "./ThreadsMarker";

const environmentId = EnvironmentId.make("env");
const main = { environmentId, threadId: ThreadId.make("main") };
const link = (id: string) => formatThreadLink(id, TITLES[id] ?? "Gone");
const mount = (text: string) =>
  render(
    <div className="bg-background p-10 text-foreground" style={{ width: 380, height: 420 }}>
      <ThreadsMarker threadRef={main} text={text} />
    </div>,
  );

const reset = async () => {
  state.projectChat = true;
  state.asked = [];
  state.navigate.mockReset();
  document.documentElement.classList.add("dark");
  await page.viewport(1280, 800);
};

it("counts the linked chats, lists them with state and cost, and opens one", async () => {
  await reset();
  await using screen = await mount(
    `Started ${link("a")}, ${link("b")} and ${link("a")}. ${link("gone")} and ${link("main")}.`,
  );
  const marker = screen.getByRole("button", { name: "2 chats" });
  await expect.element(marker).toBeVisible();
  // A closed marker asks the server for nothing.
  expect(state.asked).toEqual([]);
  await marker.click();
  await expect
    .element(screen.getByText("Working · Claude Opus 5.6 · Medium · about $0.53"))
    .toBeVisible();
  await expect.element(screen.getByText("Needs your approval", { exact: false })).toBeVisible();
  await screen.getByRole("button", { name: TITLES.b! }).click();
  expect(state.navigate.mock.calls[0]?.[0].params).toEqual({ environmentId: "env", threadId: "b" });
});

it("stays away for one chat and outside the Project chat", async () => {
  await reset();
  await using one = await mount(`Started ${link("a")}.`);
  await expect.element(one.getByRole("button")).not.toBeInTheDocument();
  state.projectChat = false;
  await using other = await mount(`Started ${link("a")} and ${link("b")}.`);
  await expect.element(other.getByRole("button")).not.toBeInTheDocument();
});

it("gives the marker a 44 px target on a phone", async () => {
  await reset();
  await page.viewport(390, 844);
  await using screen = await mount(`${link("a")} ${link("b")} ${link("c")}`);
  const marker = screen.getByRole("button", { name: "3 chats" });
  await expect.element(marker).toBeVisible();
  expect(marker.element().getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
});

it("shows a card on hover over a chat link, and asks for the cost only then", async () => {
  await reset();
  await using screen = await render(
    <p className="bg-background p-40 text-foreground">
      <MarkdownThreadLink environmentId={environmentId} threadId={ThreadId.make("a")} label="x" />
    </p>,
  );
  const anchor = screen.getByRole("link", { name: TITLES.a! });
  await expect.element(anchor).toHaveAttribute("href", "#a");
  expect(state.asked).toEqual([]);
  await anchor.hover();
  await expect
    .element(screen.getByText("Working · Claude Opus 5.6 · Medium · about $0.53"))
    .toBeVisible();
});

it("says a deleted chat is gone and shows no card", async () => {
  await reset();
  await using screen = await render(
    <MarkdownThreadLink environmentId={environmentId} threadId={ThreadId.make("gone")} label="x" />,
  );
  await expect.element(screen.getByRole("link")).toHaveAttribute("title", "This chat is gone");
});
