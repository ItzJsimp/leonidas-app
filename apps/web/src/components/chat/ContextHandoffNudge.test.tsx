// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";
import { deriveLatestContextWindowSnapshot } from "../../lib/contextWindow";
import { ContextHandoffNudge } from "./ContextHandoffNudge";

const toast = vi.hoisted(() => ({ add: vi.fn((_options: unknown) => "nudge"), close: vi.fn() }));
vi.mock("../ui/toast", () => ({ toastManager: toast }));

it("reminds once per chat across dismissals and remounts, and explains missing size quietly", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  localStorage.clear();
  const container = document.createElement("div");
  const root = createRoot(container);
  const usage = (usedTokens: number, maxTokens?: number) =>
    deriveLatestContextWindowSnapshot([], {
      usedTokens,
      ...(maxTokens === undefined ? {} : { maxTokens }),
      updatedAt: "2026-10-14T00:00:00Z",
    });
  const onHandoff = vi.fn();
  const render = (chatKey: string, usedTokens: number, maxTokens?: number, session = 1) =>
    act(async () => {
      root.render(
        <ContextHandoffNudge
          key={chatKey}
          chatKey={chatKey}
          session={session}
          contextWindow={usage(usedTokens, maxTokens)}
          onHandoff={onHandoff}
        />,
      );
    });
  try {
    await render("claude", 44_999, 100_000);
    expect(toast.add).not.toHaveBeenCalled();
    await render("claude", 45_000, 100_000);
    expect(toast.add).toHaveBeenCalledTimes(1);
    const options = toast.add.mock.calls[0]?.[0] as unknown as {
      actionProps: { children: string; onClick: () => void };
    };
    expect(options.actionProps.children).toBe("Ask me later");
    const description = options as unknown as {
      description: {
        props: { children: Array<{ props: { children: string; onClick: () => void } }> };
      };
    };
    const action = JSON.stringify(description.description.props.children[1]?.props.children);
    expect(action).toBe('"Handoff"');
    description.description.props.children[1]?.props.onClick();
    expect(onHandoff).toHaveBeenCalledOnce();
    options.actionProps.onClick();
    expect(toast.close).toHaveBeenCalledWith("nudge");
    await render("unknown", 90_000);
    expect(container.textContent).not.toContain("does not say how much memory a chat has");
    expect(toast.add).toHaveBeenCalledTimes(1);
    await render("claude", 80_000, 100_000);
    expect(toast.add).toHaveBeenCalledTimes(1);
    await render("codex", 50_000, 100_000);
    expect(toast.add).toHaveBeenCalledTimes(2);
    // A handoff closes the open reminder. The new session gets its own at 45%.
    toast.close.mockClear();
    await render("codex", 11_000, 100_000, 2);
    expect(toast.close).toHaveBeenCalledWith("nudge");
    expect(toast.add).toHaveBeenCalledTimes(2);
    await render("codex", 46_000, 100_000, 2);
    expect(toast.add).toHaveBeenCalledTimes(3);
  } finally {
    await act(async () => root.unmount());
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});
