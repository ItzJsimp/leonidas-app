import { assert, describe, it } from "@effect/vitest";

import { makeMailFilters } from "./mailFilters.ts";

const rig = () => {
  const calls: { url: string; method: string; body: unknown }[] = [];
  const filters = makeMailFilters({
    fetch: async (url, init) => {
      calls.push({ url, method: init.method, body: init.body ? JSON.parse(init.body) : undefined });
      return { status: 200, text: async () => "{}" };
    },
    getAccessToken: async () => "T",
    sleep: async () => undefined,
  });
  return { filters, calls };
};

describe("mail filters", () => {
  it("blocks a sender with a Trash filter on the settings route", async () => {
    const { filters, calls } = rig();
    await filters.create("spam@shop.example", "trash");
    assert.equal(calls[0]?.url, "https://gmail.googleapis.com/gmail/v1/users/me/settings/filters");
    assert.deepEqual(calls[0]?.body, {
      criteria: { from: "spam@shop.example" },
      action: { addLabelIds: ["TRASH"], removeLabelIds: ["INBOX"] },
    });
  });

  it("refuses a sender that carries search operators", async () => {
    const { filters, calls } = rig();
    let failed = false;
    await filters.create("a@b.test OR is:starred", "trash").catch(() => (failed = true));
    assert.isTrue(failed);
    assert.equal(calls.length, 0);
  });
});
