import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";
import { deriveLatestContextWindowSnapshot } from "../../lib/contextWindow";

const toast = vi.hoisted(() => ({ add: vi.fn((_options: unknown) => "nudge"), close: vi.fn() }));
vi.mock("../ui/toast", async (original) => ({
  ...(await original<object>()),
  toastManager: toast,
}));

import { ContextHandoffNudge } from "./ContextHandoffNudge";

const onHandoff = vi.fn();
const nudge = (
  chatKey: string,
  usedPercent: number,
  options: { running?: boolean; offer?: boolean; pending?: boolean; hiddenSize?: boolean } = {},
) => (
  <ContextHandoffNudge
    key={chatKey}
    chatKey={chatKey}
    session={1}
    offerWhenFull={options.offer ?? true}
    pending={options.pending ?? false}
    contextWindow={deriveLatestContextWindowSnapshot([], {
      usedTokens: usedPercent * 1_000,
      ...(options.hiddenSize ? {} : { maxTokens: 100_000 }),
      updatedAt: "2026-10-14T00:00:00Z",
    })}
    {...(options.running ? {} : { onHandoff })}
  />
);
interface ToastOptions {
  readonly title: string;
  readonly actionProps: { readonly onClick: () => void };
}
const titles = () => toast.add.mock.calls.map(([options]) => (options as ToastOptions).title);
const notNow = () => (toast.add.mock.lastCall![0] as ToastOptions).actionProps.onClick();

it("suggests at 45%, offers at 55%, and asks each one until the user answers", async () => {
  vi.clearAllMocks();
  await using screen = await render(nudge("a", 44));
  expect(titles()).toEqual([]);
  // A button that cannot work yet is not shown.
  await screen.rerender(nudge("a", 46, { running: true }));
  expect(titles()).toEqual([]);
  await screen.rerender(nudge("a", 46));
  expect(titles()).toEqual(["Think about a handoff"]);
  notNow();
  await screen.rerender(nudge("b", 10));
  await screen.rerender(nudge("a", 50));
  expect(titles()).toHaveLength(1);
  await screen.rerender(nudge("a", 56));
  expect(titles()).toEqual(["Think about a handoff", "This chat is over half full"]);
  // The user left with no answer, so it closes here and comes back with the chat.
  toast.close.mockClear();
  await screen.rerender(nudge("b", 10));
  expect(toast.close).toHaveBeenCalledWith("nudge");
  await screen.rerender(nudge("a", 57));
  expect(titles()).toHaveLength(3);
  // A handoff from the header answers it too.
  await screen.rerender(nudge("a", 57, { pending: true, running: true }));
  await screen.rerender(nudge("a", 58));
  expect(titles()).toHaveLength(3);
});

it("keeps to the 45% suggestion with the setting off, and stays quiet with no known size", async () => {
  vi.clearAllMocks();
  await using screen = await render(nudge("c", 90, { hiddenSize: true }));
  expect(titles()).toEqual([]);
  await screen.rerender(nudge("d", 90, { offer: false }));
  expect(titles()).toEqual(["Think about a handoff"]);
});
