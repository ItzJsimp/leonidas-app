import * as NodeEvents from "node:events";
import type { BrowserWindow } from "electron";
import { describe, expect, it, vi } from "vite-plus/test";

import { makeThreadPopouts } from "./ThreadPopouts.ts";

const NAME = "leonidas-chat-window:1";

function makeWindow() {
  const window = Object.assign(new NodeEvents.EventEmitter(), {
    destroyed: false,
    isDestroyed: () => window.destroyed,
    destroy: () => {
      window.destroyed = true;
      window.emit("closed");
    },
    webContents: Object.assign(new NodeEvents.EventEmitter(), {
      isDestroyed: () => window.destroyed,
      setWindowOpenHandler: vi.fn(),
      setBackgroundThrottling: vi.fn(),
      getZoomLevel: () => 1.5,
      setZoomLevel: vi.fn(),
    }),
  });
  return window;
}

function setup() {
  const main = makeWindow();
  const openExternal = vi.fn();
  const onInput = vi.fn();
  const popouts = makeThreadPopouts();
  popouts.install(main as unknown as BrowserWindow, { openExternal, onInput });
  const open = (name: string) => {
    const popout = makeWindow();
    main.webContents.emit("did-create-window", popout, { frameName: name });
    return popout;
  };
  return { main, openExternal, onInput, popouts, open };
}

describe("thread pop-outs", () => {
  it("allows one empty window for each name the app asked for", () => {
    const { popouts } = setup();
    const request = { url: "about:blank", frameName: NAME };
    expect(popouts.answer(request, {})).toBeNull();
    popouts.allow(NAME);
    expect(popouts.answer({ ...request, url: "https://example.com/" }, {})).toBeNull();
    expect(popouts.answer(request, {})?.action).toBe("allow");
    expect(popouts.answer(request, {})).toBeNull();
    popouts.allow("other-window");
    expect(popouts.answer({ url: "about:blank", frameName: "other-window" }, {})).toBeNull();
  });

  it("keeps the main page running only while a chat window is open", () => {
    const { main, popouts, open } = setup();
    open("leonidas-settings");
    expect(main.webContents.setBackgroundThrottling).not.toHaveBeenCalled();
    const first = open(NAME);
    const second = open("leonidas-chat-window:2");
    expect(popouts.has(first as unknown as BrowserWindow)).toBe(true);
    expect(first.webContents.setZoomLevel).toHaveBeenCalledWith(1.5);
    first.destroy();
    expect(popouts.get(NAME)).toBeNull();
    expect(main.webContents.setBackgroundThrottling).toHaveBeenLastCalledWith(false);
    second.destroy();
    expect(main.webContents.setBackgroundThrottling).toHaveBeenLastCalledWith(true);
  });

  it("sends links to the browser and never navigates the chat window", () => {
    const { onInput, openExternal, open } = setup();
    const popout = open(NAME);
    const openHandler = popout.webContents.setWindowOpenHandler.mock.calls[0]?.[0];
    expect(openHandler({ url: "https://example.com/a" })).toEqual({ action: "deny" });
    const event = { preventDefault: vi.fn() };
    popout.webContents.emit("will-navigate", event, "https://example.com/b");
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(openExternal.mock.calls).toEqual([["https://example.com/a"], ["https://example.com/b"]]);
    popout.webContents.emit("before-input-event", event, {});
    expect(onInput).toHaveBeenCalledOnce();
  });

  it.each(["did-navigate", "render-process-gone"])("closes every chat window on %s", (reason) => {
    const { main, popouts, open } = setup();
    open(NAME);
    open("leonidas-chat-window:2");
    main.webContents.emit(reason);
    expect(popouts.windows()).toEqual([]);
  });

  it("closes every chat window with the main window", () => {
    const { main, popouts, open } = setup();
    open(NAME);
    main.destroy();
    expect(popouts.windows()).toEqual([]);
  });
});
