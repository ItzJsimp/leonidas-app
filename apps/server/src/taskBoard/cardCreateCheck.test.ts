import { assert, describe, it } from "@effect/vitest";

import {
  CREATE_CHECK_MAX_TRIES,
  checkNewCard,
  claimHasProbe,
  createTryKey,
  doneWhenClaims,
  makeCreateTryCounter,
} from "./cardCreateCheck.ts";

const good = "## Done when\n\n- [ ] `vp test run a.test.ts` exits 0\n- [ ] The page shows 3 rows\n";

describe("checkNewCard", () => {
  it("passes a card with testable claims", () => {
    assert.deepEqual(checkNewCard({ title: "Add retry", description: good }), {
      ok: true,
      errors: [],
    });
  });

  it("fails a card with no Done when section", () => {
    const result = checkNewCard({ title: "Add retry", description: "Make it better." });
    assert.isFalse(result.ok);
    assert.include(result.errors[0], "## Done when");
  });

  it("fails a card with one claim", () => {
    const result = checkNewCard({
      title: "Add retry",
      description: "## Done when\n\n- [ ] `vp test run a.test.ts` exits 0\n",
    });
    assert.isFalse(result.ok);
    assert.include(result.errors.join(" "), "at least 2");
  });

  it("fails a card with more than 6 claims", () => {
    const claims = Array.from({ length: 7 }, (_, i) => `- [ ] \`check ${i}\` exits 0`).join("\n");
    const result = checkNewCard({ title: "Add retry", description: `## Done when\n\n${claims}\n` });
    assert.isFalse(result.ok);
    assert.include(result.errors.join(" "), "limit is 6");
  });

  it("fails claims that name no probe", () => {
    const result = checkNewCard({
      title: "Speed up search",
      description: "## Done when\n\n- [ ] Search feels faster\n- [ ] Users are happy\n",
    });
    assert.isFalse(result.ok);
    assert.include(result.errors.join(" "), "testable");
  });

  it("fails a task that waits for a human decision", () => {
    const result = checkNewCard({ title: "Decide the sync plan", description: good });
    assert.isFalse(result.ok);
    assert.include(result.errors.join(" "), "request");
  });
});

describe("doneWhenClaims and claimHasProbe", () => {
  it("reads checked and unchecked claims and stops at the next section", () => {
    const body = `${good}\n## Notes\n\n- [ ] not a claim\n`;
    assert.deepEqual(doneWhenClaims(body), [
      "`vp test run a.test.ts` exits 0",
      "The page shows 3 rows",
    ]);
  });

  it("accepts a command, a file, a number or a visible result as a probe", () => {
    assert.isTrue(claimHasProbe("`vp lint` exits 0"));
    assert.isTrue(claimHasProbe("Edit src/index.ts"));
    assert.isTrue(claimHasProbe("List has 4 rows"));
    assert.isTrue(claimHasProbe("Dialog shows an error"));
    assert.isFalse(claimHasProbe("Search feels faster"));
  });
});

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
