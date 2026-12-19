import { beforeEach, describe, expect, it } from "vite-plus/test";

import { setSidebarCards, useSidebarCards } from "./sidebarCards";

describe("setSidebarCards", () => {
  beforeEach(() => useSidebarCards.setState({ byThread: new Map() }));

  it("keeps the stored map and card objects when nothing changed", () => {
    setSidebarCards(new Map([["t1", { id: "a", title: "A" }]]));
    const first = useSidebarCards.getState().byThread;
    const card = first.get("t1");
    setSidebarCards(new Map([["t1", { id: "a", title: "A" }]]));
    expect(useSidebarCards.getState().byThread).toBe(first);
    expect(useSidebarCards.getState().byThread.get("t1")).toBe(card);
  });

  it("stores a new map when a title changes or a chat loses its card, keeping the other cards", () => {
    setSidebarCards(
      new Map([
        ["t1", { id: "a", title: "A" }],
        ["t2", { id: "b", title: "B" }],
      ]),
    );
    const b = useSidebarCards.getState().byThread.get("t2");
    setSidebarCards(new Map([["t2", { id: "b", title: "B" }]]));
    expect([...useSidebarCards.getState().byThread.keys()]).toEqual(["t2"]);
    expect(useSidebarCards.getState().byThread.get("t2")).toBe(b);
    setSidebarCards(new Map([["t2", { id: "b", title: "B2" }]]));
    expect(useSidebarCards.getState().byThread.get("t2")?.title).toBe("B2");
  });
});
