import "../../index.css";
import type { LegendListRef } from "@legendapp/list/react";
import { EnvironmentId, MessageId } from "@t3tools/contracts";
import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { createRef } from "react";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { __setClientSettingsForTests } from "../../hooks/useSettings";
import { MessagesTimeline } from "./MessagesTimeline";

const message = (id: string, role: "user" | "assistant", text: string, second: number) => {
  const createdAt = `2026-12-26T10:00:${String(second).padStart(2, "0")}.000Z`;
  return {
    id,
    kind: "message" as const,
    createdAt,
    message: {
      id: MessageId.make(id),
      role,
      text,
      runId: null,
      createdAt,
      updatedAt: createdAt,
      streaming: false,
    },
  };
};

const chat = (replyLines: number) => [
  message("question-0", "user", "Earlier question.", 1),
  message("answer-0", "assistant", "Earlier answer.\n\n".repeat(40), 2),
  message("question-1", "user", "Latest question.", 3),
  message("answer-1", "assistant", "Latest answer.\n\n".repeat(replyLines), 4),
];

let thread = 0;
async function openChat(replyLines: number) {
  await page.viewport(1000, 700);
  const listRef = createRef<LegendListRef | null>();
  const onIsAtEndChange = vi.fn();
  const container = document.createElement("div");
  container.style.cssText = "height: 600px; width: 800px";
  const element = (lines: number) => (
    <MessagesTimeline
      isWorking={false}
      activeTurnInProgress={false}
      listRef={listRef}
      latestRun={null}
      turnDiffSummaries={[]}
      providerStatuses={[]}
      runs={[]}
      routeThreadKey={`environment-local:thread-${thread++}`}
      onOpenTurnDiff={() => {}}
      onOpenThread={() => {}}
      onForkFromRun={async () => {}}
      onRollbackCheckpoint={() => {}}
      supportsConversationRollback={false}
      onRevertToTurnCount={() => {}}
      isRevertingCheckpoint={false}
      onImageExpand={() => {}}
      activeThreadEnvironmentId={EnvironmentId.make("environment-local")}
      markdownCwd={undefined}
      resolvedTheme="light"
      timestampFormat="locale"
      workspaceRoot={undefined}
      anchorMessageId={null}
      onAnchorReady={() => {}}
      onAnchorSizeChanged={() => {}}
      contentInsetEndAdjustment={0}
      liveFollowEnabled
      onIsAtEndChange={onIsAtEndChange}
      onManualNavigation={() => {}}
      timelineEntries={chat(lines) as never}
    />
  );
  const screen = await render(element(replyLines), { container });
  const switchChat = () => screen.rerender(element(replyLines));
  const view = () => listRef.current!.getScrollableNode() as HTMLElement;
  const toEnd = () => view().scrollHeight - view().clientHeight - view().scrollTop;
  const questionTop = () =>
    page.getByText("Latest question.").element().getBoundingClientRect().top -
    view().getBoundingClientRect().top;
  const visible = () => getComputedStyle(view()).visibility;
  return { screen, switchChat, onIsAtEndChange, toEnd, questionTop, visible };
}

function openAtLastMessage(openThreadsAtLastUserMessage: boolean): Disposable {
  __setClientSettingsForTests({ ...DEFAULT_CLIENT_SETTINGS, openThreadsAtLastUserMessage });
  return { [Symbol.dispose]: () => __setClientSettingsForTests(DEFAULT_CLIENT_SETTINGS) };
}

describe("where a chat opens", () => {
  it("puts the last message at the top of a long reply and stops following the end", async () => {
    using _settings = openAtLastMessage(true);
    const chat = await openChat(80);
    await using _screen = chat.screen;
    await vi.waitFor(() => {
      expect(chat.visible()).toBe("visible");
      expect(chat.questionTop()).toBeGreaterThanOrEqual(0);
      expect(chat.questionTop()).toBeLessThan(80);
      expect(chat.toEnd()).toBeGreaterThan(1);
      expect(chat.onIsAtEndChange).toHaveBeenLastCalledWith(false);
    });
  });

  it("switches to another chat with no blank step", async () => {
    using _settings = openAtLastMessage(true);
    const chat = await openChat(80);
    await using _screen = chat.screen;
    await vi.waitFor(() => expect(chat.visible()).toBe("visible"));
    await chat.switchChat();
    expect(chat.visible()).toBe("visible");
    await vi.waitFor(() => expect(chat.questionTop()).toBeLessThan(80));
  });

  it("stays at the end when the reply fits", async () => {
    using _settings = openAtLastMessage(true);
    const chat = await openChat(2);
    await using _screen = chat.screen;
    await vi.waitFor(() => {
      expect(chat.visible()).toBe("visible");
      expect(Math.abs(chat.toEnd())).toBeLessThanOrEqual(1);
    });
    expect(chat.onIsAtEndChange).not.toHaveBeenLastCalledWith(false);
  });

  it("opens at the end when the setting is off", async () => {
    using _settings = openAtLastMessage(false);
    const chat = await openChat(80);
    await using _screen = chat.screen;
    await vi.waitFor(() => {
      expect(chat.visible()).toBe("visible");
      expect(Math.abs(chat.toEnd())).toBeLessThanOrEqual(1);
    });
  });
});
