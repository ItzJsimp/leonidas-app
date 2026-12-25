import "~/index.css";

import { EnvironmentId, ThreadId, type ScopedThreadRef } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Exit from "effect/Exit";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { create } from "zustand";

import { render } from "../../../test/render";

interface Request {
  readonly id: string;
  readonly helper: string;
  readonly kind: "command" | "file-change" | "user_input";
  readonly prompt?: string;
  readonly questions?: ReadonlyArray<object>;
  readonly capability?: "live" | "not_resumable";
}

const TITLES: Record<string, string> = { a: "Fix the settings page", b: "Measure the usage page" };
const NOW = DateTime.makeUnsafe("2026-12-24T04:00:00Z");
/** The server's record. Each test changes it, as an answer or another device would. */
const useServer = create<{ readonly requests: ReadonlyArray<Request> }>(() => ({ requests: [] }));
const drop = (id: string) =>
  useServer.setState(({ requests }) => ({ requests: requests.filter((one) => one.id !== id) }));

type Sent = { input: { threadId: string; requestId: string; decision?: string; answers?: object } };
const send = vi.fn<(sent: Sent) => Promise<unknown>>();

vi.mock(import("~/state/entities"), async (original) => ({
  ...(await original()),
  useThreadShell: (() => null) as never,
  useThreadRefs: (() => []) as never,
  useProject: (() => null) as never,
  useChildThreadInputs: (() => {
    const requests = useServer((server) => server.requests);
    return [...new Set(requests.map(({ helper }) => helper))].map((id) => ({
      id,
      title: TITLES[id],
    }));
  }) as never,
  useThreadProjection: ((ref: ScopedThreadRef) => {
    const requests = useServer((server) => server.requests).filter(
      ({ helper }) => helper === ref.threadId,
    );
    return {
      projection: {
        runtimeRequests: requests.map(({ id, kind, capability = "live" }) => ({
          id,
          kind,
          status: "pending",
          createdAt: NOW,
          responseCapability: { type: capability },
        })),
        turnItems: requests.map(({ id, kind, prompt, questions }, ordinal) => ({
          type: kind === "user_input" ? "user_input_request" : "approval_request",
          requestId: id,
          ordinal,
          prompt,
          questions,
        })),
      },
    };
  }) as never,
}));
vi.mock("~/state/use-orchestration-command", () => ({ useOrchestrationCommand: () => send }));

import { HelperAsks } from "./HelperAsks";

const threadRef = { environmentId: EnvironmentId.make("env"), threadId: ThreadId.make("main") };
const command = (id: string, helper: string, prompt: string): Request => ({
  id,
  helper,
  kind: "command",
  prompt,
});
const color = {
  id: "color",
  header: "Color",
  question: "Which color should the button have?",
  options: [
    { label: "Blue", description: "Matches the other buttons." },
    { label: "Green", description: "Stands out more." },
  ],
};

const mount = async (requests: ReadonlyArray<Request>, width = 640) => {
  document.documentElement.classList.add("dark");
  useServer.setState({ requests });
  // Like the server: a taken answer closes the request.
  send.mockReset().mockImplementation(async ({ input }) => {
    drop(input.requestId);
    return { _tag: "Success" };
  });
  return render(
    <div className="bg-background p-2 text-foreground" style={{ width }}>
      <HelperAsks threadRef={threadRef} turn={`turn-${Math.random()}`} />
    </div>,
  );
};
const decisions = () =>
  send.mock.calls.map(([{ input }]) => [input.threadId, input.requestId, input.decision]);

it("sends Allow and Deny to the helper that asked, with several asking at once", async () => {
  await using screen = await mount([
    command("r1", "a", "vp test run"),
    command("r2", "a", "git push origin fix"),
    command("r3", "b", "rm -rf dist"),
  ]);
  const cards = screen.getByRole("region");
  expect(cards.elements()).toHaveLength(3);
  const first = screen.getByRole("region").filter({ hasText: "vp test run" });
  const last = screen.getByRole("region").filter({ hasText: "rm -rf dist" });
  await expect.element(last.getByRole("link", { name: "Measure the usage page" })).toBeVisible();
  await last.getByRole("button", { name: /^Deny/ }).click();
  await first.getByRole("button", { name: /^Allow/ }).click();
  await expect.poll(() => cards.elements().length).toBe(1);
  expect(decisions()).toEqual([
    ["b", "r3", "decline"],
    ["a", "r1", "accept"],
  ]);
  // The choices stay as one line each, and the request that is left still waits.
  await expect.element(screen.getByText("Deny", { exact: true }).first()).toBeVisible();
  await expect.element(screen.getByText("git push origin fix")).toBeVisible();
});

it("a double click answers one request only", async () => {
  await using screen = await mount([command("r1", "a", "one"), command("r2", "a", "two")]);
  await userEvent.dblClick(screen.getByRole("button", { name: /^Allow/ }).first());
  await expect.poll(() => screen.getByRole("region").elements().length).toBe(1);
  expect(decisions()).toEqual([["a", "r1", "accept"]]);
});

it("clears when the prompt is answered in the helper or goes away", async () => {
  await using screen = await mount([command("r1", "a", "vp test run")]);
  await expect.element(screen.getByRole("button", { name: /^Allow/ })).toBeVisible();
  drop("r1");
  await expect.element(screen.getByRole("region")).not.toBeInTheDocument();
  expect(send).not.toHaveBeenCalled();
  expect(screen.container.querySelector("[data-helper-asks]")).toBeNull();
});

it("keeps the card with the reason when the answer does not arrive", async () => {
  await using screen = await mount([command("r1", "a", "vp test run")]);
  send.mockReset().mockResolvedValue(Exit.die(new Error("The helper already stopped.")));
  await screen.getByRole("button", { name: /^Allow/ }).click();
  await expect.element(screen.getByRole("alert")).toHaveTextContent("The helper already stopped.");
  await expect.element(screen.getByRole("button", { name: /^Allow/ })).toBeEnabled();
});

it("keeps wider answers behind More choices, and says what each leads to", async () => {
  await using screen = await mount([command("r1", "a", "vp test run")]);
  await screen.getByRole("button", { name: "Allow" }).hover();
  await expect.element(page.getByText("The helper does this once and carries on.")).toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: /^Always allow/ }))
    .not.toBeInTheDocument();
  await screen.getByRole("button", { name: "More choices" }).click();
  await screen.getByRole("button", { name: /^Always allow/ }).click();
  expect(decisions()).toEqual([["a", "r1", "acceptForSession"]]);
});

it("answers a question with an option, with own words, and folds", async () => {
  const ask = (id: string, helper: string): Request => ({
    id,
    helper,
    kind: "user_input",
    questions: [color],
  });
  await using screen = await mount([ask("q1", "a"), ask("q2", "b")]);
  const a = screen.getByRole("region", { name: new RegExp(`^${TITLES.a}`) });
  const b = screen.getByRole("region", { name: new RegExp(`^${TITLES.b}`) });
  await a.getByRole("button", { name: "Fold this request" }).click();
  await expect.element(a.getByRole("radio", { name: /Green/ })).not.toBeInTheDocument();
  await a.getByRole("button", { name: "Show this request" }).click();
  await a.getByRole("radio", { name: /Green/ }).click();
  // A digit key belongs to the composer, never to a card in the chat.
  await userEvent.keyboard("1");
  await a.getByRole("button", { name: /^Send answer/ }).click();
  await b.getByRole("textbox").fill("Use the brand red");
  await b.getByRole("button", { name: /^Send answer/ }).click();
  await expect.poll(() => send.mock.calls.length).toBe(2);
  expect(send.mock.calls.map(([{ input }]) => [input.threadId, input.answers])).toEqual([
    ["a", { color: "Green" }],
    ["b", { color: "Use the brand red" }],
  ]);
  await expect.element(screen.getByText("Green", { exact: true })).toBeVisible();
});

it("answers a request with several questions", async () => {
  const size = { ...color, id: "size", header: "Size", question: "Which size?" };
  await using screen = await mount([
    { id: "q1", helper: "a", kind: "user_input", questions: [color, size] },
  ]);
  await expect.element(screen.getByRole("region", { name: /has 2 questions/ })).toBeVisible();
  await screen.getByRole("radio", { name: /Blue/ }).click();
  await expect.element(screen.getByText("Which size?")).toBeVisible();
  await expect.poll(() => new Promise((done) => setTimeout(done, 350, true))).toBe(true);
  await screen.getByRole("radio", { name: /Green/ }).click();
  await screen.getByRole("button", { name: /^Send 2 answers/ }).click();
  expect(send.mock.calls[0]?.[0].input.answers).toEqual({ color: "Blue", size: "Green" });
});

it("offers no answer when the AI service is gone", async () => {
  await using screen = await mount([
    { ...command("r1", "a", "vp test run"), capability: "not_resumable" },
  ]);
  await expect.element(screen.getByText("The AI service stopped.", { exact: false })).toBeVisible();
  await expect.element(screen.getByRole("button", { name: /^Allow/ })).not.toBeInTheDocument();
});

it("fits a 390 px phone, with 44 px answers", async () => {
  await page.viewport(390, 844);
  await using screen = await mount([command("r1", "a", "unbroken".repeat(60))], 390);
  await expect.element(screen.getByRole("button", { name: /^Allow/ })).toBeVisible();
  expect(screen.container.firstElementChild!.scrollWidth).toBeLessThanOrEqual(390);
  const short = [...screen.container.querySelectorAll("button, a")].filter(
    (control) => control.getBoundingClientRect().height < 44,
  );
  expect(short).toEqual([]);
});
