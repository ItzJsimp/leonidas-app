import { expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  place: vi.fn(async (_prompt: string) => undefined),
  providers: [] as unknown[],
  sent: vi.fn(),
}));
vi.mock("@effect/atom-react", async (original) => ({
  ...(await original<typeof import("@effect/atom-react")>()),
  useAtomValue: () => mocks.providers,
}));
vi.mock("~/components/taskBoard/DirectionSection", () => ({
  usePlacePrompt: () => ({ place: mocks.place, notice: null, fallbackText: null }),
}));
vi.mock("~/lib/usageAnalytics/sendUsageEvent", () => ({ sendUsageEvent: mocks.sent }));
vi.mock("./useAiName", () => ({ useAiName: () => "Sage" }));

import { render } from "../../test/render";
import { Starts } from "./Starts";

const signedIn = [{ enabled: true, auth: { status: "authenticated" } }];

it("types the words in a new chat when the user presses a start, and counts the press", async () => {
  vi.clearAllMocks();
  mocks.providers = signedIn;
  await using screen = await render(<Starts page="tasks" />);
  await screen.getByRole("button", { name: /My first task/ }).click();
  await vi.waitFor(() => expect(mocks.place).toHaveBeenCalledOnce());
  expect(mocks.place.mock.calls[0]![0]).toContain("Done when");
  expect(mocks.sent).toHaveBeenCalledWith("start_pressed", { page: "tasks", start: "first-task" });
});

it("says an AI account is needed and types nothing when none is connected", async () => {
  vi.clearAllMocks();
  mocks.providers = [];
  await using screen = await render(<Starts page="tasks" />);
  const row = screen.getByRole("button", { name: /My first task/ });
  await expect.element(row).toBeDisabled();
  await expect.element(screen.getByRole("link", { name: "Connect one" })).toBeVisible();
  expect(mocks.place).not.toHaveBeenCalled();
});

it("runs the control of the page and leaves out a start the page cannot wire", async () => {
  vi.clearAllMocks();
  mocks.providers = [];
  const pick = vi.fn();
  await using screen = await render(<Starts page="projects" actions={{ "add-folder": pick }} />);
  await screen.getByRole("button", { name: /Add a folder I work in/ }).click();
  expect(pick).toHaveBeenCalledOnce();
  expect(mocks.place).not.toHaveBeenCalled();
  await using bare = await render(<Starts page="projects" />);
  expect(bare.getByRole("button", { name: /Add a folder I work in/ }).elements()).toHaveLength(0);
});

it("shows only the connect step on Mail until Mail is connected", async () => {
  vi.clearAllMocks();
  mocks.providers = signedIn;
  const connect = vi.fn();
  await using screen = await render(
    <Starts page="mail" actions={{ "connect-mail": connect }} connected={{ mail: false }} />,
  );
  await expect.element(screen.getByRole("button", { name: /Connect Gmail/ })).toBeVisible();
  expect(screen.getByRole("button", { name: /Sort my inbox/ }).elements()).toHaveLength(0);
  await using after = await render(<Starts page="mail" connected={{ mail: true }} />);
  await expect.element(after.getByRole("button", { name: /Sort my inbox/ })).toBeVisible();
  expect(after.getByRole("button", { name: /Connect Gmail/ }).elements()).toHaveLength(0);
});
