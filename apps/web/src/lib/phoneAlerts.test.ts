import { describe, expect, it } from "vite-plus/test";

import { keyToBytes } from "./phoneAlerts";

describe("keyToBytes", () => {
  it("turns a url-safe base64 server key into bytes", () => {
    expect([...keyToBytes("BAUG_-4")]).toEqual([4, 5, 6, 255, 238]);
  });
  it("accepts padding that was left off", () => {
    expect(keyToBytes("AQI").length).toBe(2);
  });
});
