import { page, userEvent } from "vite-plus/test/browser";
import { expect, it, vi } from "vite-plus/test";

import { render, stubGlobal } from "../../../test/render";
import { AssistantSkillUses } from "./AssistantSkillUses";
import { MAX_BLOCKED_CHATS, MAX_THUMBS } from "./useSkillUseFeedback";

/** An empty store for one test, emptied again on dispose. */
function cleanStorage(): Disposable {
  localStorage.clear();
  return { [Symbol.dispose]: () => localStorage.clear() };
}

async function open(threadKey: string, onFillMessage = vi.fn(), messageId = "message-1") {
  const screen = await render(
    <AssistantSkillUses
      uses={[{ name: "grill-me", reason: "sharpen the plan" }]}
      messageId={messageId}
      threadKey={threadKey}
      onFillMessage={onFillMessage}
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: /Used grill-me/ }));
  return screen;
}

const button = (name: string) => page.getByRole("button", { name });
const press = (name: string) => userEvent.click(button(name));

const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? "{}");

const STOP = "Ask the agent to stop using grill-me in this chat";
const ALLOW = "Allow grill-me again in this chat";

it("Stop asks the agent and stays on for that chat only", async () => {
  using _storage = cleanStorage();
  const fill = vi.fn();
  {
    await using _screen = await open("chat-a", fill);
    await press(STOP);
    expect(fill).toHaveBeenCalledWith("Do not use the grill-me skill in this chat.");
  }
  {
    await using _screen = await open("chat-a", fill, "message-2");
    await expect.element(button(ALLOW)).toBeVisible();
  }
  await using _screen = await open("chat-b");
  await expect.element(button(STOP)).toBeVisible();
  expect(button(ALLOW).query()).toBeNull();
});

it("keeps thumbs in local storage and makes no network call", async () => {
  using _storage = cleanStorage();
  const network = vi.fn();
  using _fetch = stubGlobal("fetch", network);
  using _xhr = stubGlobal("XMLHttpRequest", network);
  using _socket = stubGlobal("WebSocket", network);
  using _events = stubGlobal("EventSource", network);
  using _beacon = vi.spyOn(navigator, "sendBeacon").mockImplementation(network);
  await using _screen = await open("chat-a");
  await press("Good pick");
  expect(stored("leonidas:skill-use-feedback")).toEqual({ "message-1:grill-me": "up" });
  await press("Good pick");
  expect(stored("leonidas:skill-use-feedback")).toEqual({});
  await press(STOP);
  await press(ALLOW);
  expect(network).not.toHaveBeenCalled();
});

it("drops the oldest records when a store is full", async () => {
  using _storage = cleanStorage();
  const thumbs = Object.fromEntries(
    Array.from({ length: MAX_THUMBS }, (_, i) => [`old-${i}:x`, "up"]),
  );
  const chats = Object.fromEntries(
    Array.from({ length: MAX_BLOCKED_CHATS }, (_, i) => [`old-${i}`, ["x"]]),
  );
  localStorage.setItem("leonidas:skill-use-feedback", JSON.stringify(thumbs));
  localStorage.setItem("leonidas:skill-use-blocked", JSON.stringify(chats));
  await using _screen = await open("chat-new");
  await press("Wrong pick");
  await press(STOP);

  const feedback = Object.keys(stored("leonidas:skill-use-feedback"));
  const blocked = Object.keys(stored("leonidas:skill-use-blocked"));
  expect([feedback.length, feedback[0], feedback.at(-1)]).toEqual([
    MAX_THUMBS,
    "old-1:x",
    "message-1:grill-me",
  ]);
  expect([blocked.length, blocked[0], blocked.at(-1)]).toEqual([
    MAX_BLOCKED_CHATS,
    "old-1",
    "chat-new",
  ]);
});
