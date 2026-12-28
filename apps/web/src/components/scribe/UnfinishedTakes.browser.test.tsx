import { EnvironmentId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { act, render } from "../../../test/render";

const mocks = vi.hoisted(() => ({
  query: { data: null as unknown, error: null, refresh: vi.fn() },
  retry: vi.fn(),
  remove: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("@effect/atom-react", async (original) => ({
  ...(await original<typeof import("@effect/atom-react")>()),
  useAtomValue: () => true,
}));
vi.mock("~/state/query", () => ({ useEnvironmentQuery: () => mocks.query }));
vi.mock("~/state/scribe", () => ({
  scribeFailedQuery: () => "failed",
  scribeRetry: { permissionAtom: () => null, run: mocks.retry },
  scribeDeleteFailed: { run: mocks.remove },
}));
vi.mock("~/state/use-atom-command", () => ({
  useAtomCommand: (command: { run: unknown }) => command.run,
}));
vi.mock("~/confirmDialog", () => ({ requestConfirmDialog: mocks.confirm }));
import { INITIAL_SCRIBE_LIVE, type ScribeLiveSnapshot } from "./scribeLive.logic";
import { UnfinishedTakes } from "./UnfinishedTakes";

const environmentId = EnvironmentId.make("env-1");
const live: ScribeLiveSnapshot = { ...INITIAL_SCRIBE_LIVE, connected: true, state: "ready" };

it("lists each take, retries the chosen one and asks before a delete", async () => {
  mocks.query.data = {
    items: [
      { id: "2-64460", at: new Date().toISOString(), durationMs: 64_460, private: false },
      { id: "1-5000", at: new Date().toISOString(), durationMs: 5_000, private: true },
    ],
  };
  mocks.retry.mockResolvedValue({ _tag: "Success", value: { state: "processing" } });
  mocks.remove.mockResolvedValue({ _tag: "Success", value: { deleted: true } });
  const list = (state: ScribeLiveSnapshot) => (
    <UnfinishedTakes environmentId={environmentId} live={state} />
  );
  await using screen = await render(list(live), { router: false });
  const row = (index: number) => screen.container.querySelectorAll("li")[index]!;
  const press = (index: number, name: string) =>
    act(() => {
      [...row(index).querySelectorAll("button")]
        .find((item) => (item.getAttribute("aria-label") ?? item.textContent) === name)!
        .click();
    });

  expect(row(0).textContent).toContain("1m 4s");
  expect(row(1).textContent).toContain("Private");

  await press(1, "Retry");
  expect(mocks.retry).toHaveBeenCalledWith({ environmentId, input: { id: "1-5000" } });
  // The engine works, then it is ready: the list is read again and the button comes back.
  await screen.rerender(list({ ...live, state: "processing" }));
  expect(row(1).textContent).toContain("Retrying…");
  mocks.query.refresh.mockClear();
  await screen.rerender(list(live));
  expect(mocks.query.refresh).toHaveBeenCalled();
  expect(row(1).textContent).not.toContain("Retrying…");

  mocks.confirm.mockResolvedValueOnce(false);
  await press(0, "Delete recording");
  expect(mocks.remove).not.toHaveBeenCalled();
  mocks.confirm.mockResolvedValueOnce(true);
  await press(0, "Delete recording");
  expect(mocks.remove).toHaveBeenCalledWith({ environmentId, input: { id: "2-64460" } });
});
