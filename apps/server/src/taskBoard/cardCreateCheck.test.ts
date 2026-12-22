import { assert, describe, it } from "@effect/vitest";

import { CREATE_CHECK_MAX_TRIES, createTryKey, makeCreateTryCounter } from "./cardCreateCheck.ts";

describe("makeCreateTryCounter", () => {
  it("counts failed tries per key and clears them", () => {
    const counter = makeCreateTryCounter();
    const key = createTryKey("thread-1", "  Speed   up Search ");
    assert.equal(key, createTryKey("thread-1", "speed up search"));
    assert.equal(counter.fail(key), 1);
    assert.equal(counter.fail(key), 2);
    assert.equal(counter.fail(createTryKey("thread-2", "speed up search")), 1);
    counter.clear(key);
    assert.equal(counter.fail(key), 1);
    assert.equal(CREATE_CHECK_MAX_TRIES, 3);
  });
});
