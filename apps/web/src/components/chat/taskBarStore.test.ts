import { describe, expect, it } from "vite-plus/test";

import { useTaskBarStore } from "./taskBarStore";

describe("task bar store", () => {
  it("starts collapsed and only remembers a choice for this session", () => {
    expect(useTaskBarStore.getState().expanded).toBe(false);
    useTaskBarStore.getState().setExpanded(true);
    expect(useTaskBarStore.getState().expanded).toBe(true);
    useTaskBarStore.getState().setExpanded(false);
    expect("persist" in useTaskBarStore).toBe(false);
  });

  it("does not open for a review", () => {
    expect("syncReview" in useTaskBarStore.getState()).toBe(false);
  });
});
