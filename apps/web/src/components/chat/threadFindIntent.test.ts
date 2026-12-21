import { afterEach, expect, it, vi } from "vite-plus/test";
import { queueThreadFind, takeThreadFind } from "./threadFindIntent";

afterEach(() => {
  vi.useRealTimers();
  takeThreadFind("t");
});

it("hands the queued find to its thread once", () => {
  queueThreadFind("t", " skills ", "m1");
  expect(takeThreadFind("other")).toBeNull();
  expect(takeThreadFind("t")).toMatchObject({ query: "skills", entryId: "m1" });
  expect(takeThreadFind("t")).toBeNull();
});

it("keeps the snippet click when the row click follows", () => {
  queueThreadFind("t", "skills", "snippet-message");
  queueThreadFind("t", "skills", "newest-message", true);
  expect(takeThreadFind("t")?.entryId).toBe("snippet-message");
});

it("drops a find nobody opened within 10 seconds", () => {
  vi.useFakeTimers();
  queueThreadFind("t", "skills", "m1");
  vi.advanceTimersByTime(10_001);
  expect(takeThreadFind("t")).toBeNull();
});

it("ignores an empty query", () => {
  queueThreadFind("t", "  ", "m1");
  expect(takeThreadFind("t")).toBeNull();
});
