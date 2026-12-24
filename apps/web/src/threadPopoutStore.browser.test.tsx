import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { createPortal } from "react-dom";
import { describe, expect, it, vi } from "vite-plus/test";

import { render } from "../test/render";
import { isElementOfAnyWindow } from "./lib/ownerWindow";
import {
  closeAllThreadPopouts,
  closeThreadPopout,
  isThreadPoppedOut,
  openThreadPopout,
  useThreadPopoutStore,
} from "./threadPopoutStore";

const ref = scopeThreadRef(EnvironmentId.make("environment:a"), ThreadId.make("thread"));
const other = scopeThreadRef(EnvironmentId.make("environment:a"), ThreadId.make("other"));
const loadChat = async () => ({ ChatView: () => null, ensurePierreIconSprite: () => {} }) as never;

// A frame stands in for the window: like a popup it has its own document and its own `Element`.
function fakeWindows() {
  const frames: HTMLIFrameElement[] = [];
  const open = vi.spyOn(window, "open").mockImplementation(() => {
    const frame = document.createElement("iframe");
    document.body.append(frame);
    frames.push(frame);
    const child = frame.contentWindow!;
    child.close = () => {
      child.dispatchEvent(new Event("pagehide"));
      frame.remove();
    };
    return child;
  });
  return {
    frames,
    open,
    [Symbol.dispose]: () => {
      closeAllThreadPopouts();
      for (const frame of frames) frame.remove();
      open.mockRestore();
    },
  };
}

describe("chat windows", () => {
  it("draws nodes the app's own checks accept, and copies the page's look", async () => {
    using _windows = fakeWindows();
    document.documentElement.classList.add("popout-test-theme");
    const style = document.createElement("style");
    style.textContent = "[data-popout-test] { color: rgb(1, 2, 3) }";
    document.head.append(style);
    await openThreadPopout(ref, loadChat);
    const popout = useThreadPopoutStore.getState().popouts[0]!;
    const view = popout.window;
    expect(view.document.documentElement.classList.contains("popout-test-theme")).toBe(true);

    await using _screen = await render(createPortal(<p data-popout-test="">Hello</p>, popout.chat));
    const text = view.document.querySelector("[data-popout-test]")!;
    expect(text instanceof HTMLElement).toBe(true);
    expect(view.getComputedStyle(text).color).toBe("rgb(1, 2, 3)");
    // The window made its own body, so only the shared check knows it.
    expect(view.document.body instanceof Element).toBe(false);
    expect(isElementOfAnyWindow(view.document.body)).toBe(true);

    // A theme change reaches a window that is already open.
    style.textContent = "[data-popout-test] { color: rgb(4, 5, 6) }";
    document.documentElement.classList.remove("popout-test-theme");
    await vi.waitFor(() => {
      expect(view.getComputedStyle(text).color).toBe("rgb(4, 5, 6)");
      expect(view.document.documentElement.classList.contains("popout-test-theme")).toBe(false);
    });
    style.remove();
  });

  it("opens one window for each chat", async () => {
    using windows = fakeWindows();
    await Promise.all([openThreadPopout(ref, loadChat), openThreadPopout(ref, loadChat)]);
    await openThreadPopout(ref, loadChat);
    await openThreadPopout(other, loadChat);
    expect(windows.open).toHaveBeenCalledTimes(2);
    closeThreadPopout(ref);
    expect([isThreadPoppedOut(ref), isThreadPoppedOut(other)]).toEqual([false, true]);
  });

  it("returns the chat when the user closes its window", async () => {
    using _windows = fakeWindows();
    await openThreadPopout(ref, loadChat);
    useThreadPopoutStore.getState().popouts[0]!.window.close();
    expect(isThreadPoppedOut(ref)).toBe(false);
    expect(useThreadPopoutStore.getState().workingKey).toBeNull();
  });

  it("leaves no window behind when it is refused, fails to load or is overtaken", async () => {
    using windows = fakeWindows();
    windows.open.mockReturnValueOnce(null);
    expect(await openThreadPopout(ref, loadChat)).toBe(false);
    await expect(openThreadPopout(ref, () => Promise.reject(new Error("offline")))).rejects.toThrow(
      "offline",
    );
    const slow = openThreadPopout(ref, () => new Promise(() => {}));
    await vi.waitFor(() => expect(windows.frames).toHaveLength(2));
    closeAllThreadPopouts();
    expect(await slow).toBe(true);
    expect(windows.frames.some((frame) => frame.isConnected)).toBe(false);
    expect(useThreadPopoutStore.getState().popouts).toEqual([]);
  });
});
