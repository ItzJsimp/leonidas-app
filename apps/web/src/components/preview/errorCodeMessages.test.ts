import { describe, expect, it } from "vite-plus/test";

import { describePreviewError } from "./errorCodeMessages";

describe("describePreviewError", () => {
  it("explains known codes and never shows a raw code as the sentence", () => {
    expect(describePreviewError("ERR_CONNECTION_REFUSED")).toBe("Connection refused");
    expect(describePreviewError("ERR_UNSAFE_PORT")).toBe("The page did not load");
    expect(describePreviewError("")).toBe("The page did not load");
  });
});
