import { expect, it } from "vite-plus/test";
import { claimUnfinishedTake, keepTake } from "./takeVault";

const claim = () => claimUnfinishedTake(new AbortController().signal);
const texts = (parts: readonly Blob[]) => Promise.all(parts.map((part) => part.text()));
/** Saves run in the background, so wait until the database has them. */
const settled = () => new Promise((done) => setTimeout(done, 100));

/** Leaves no take behind for the next test. */
const emptyVault = (): AsyncDisposable => ({
  async [Symbol.asyncDispose]() {
    for (let take = await claim(); take; take = await claim()) await take.discard();
  },
});

it("gives an unfinished take back, in spoken order, one blob per recorder part", async () => {
  await using _vault = emptyVault();
  const take = keepTake();
  take.save(0, new Blob(["one "], { type: "audio/webm" }));
  take.save(1, new Blob(["three"], { type: "audio/webm" }));
  take.save(0, new Blob(["two"], { type: "audio/webm" }));
  await settled();
  take.release();
  const found = await claim();
  expect(await texts(found!.parts)).toEqual(["one two", "three"]);
  expect(found!.parts[0]!.type).toBe("audio/webm");
  await found!.discard();
  expect(await claim()).toBeNull();
});

it("waits for a take that is still recording, and gives it to one claimer", async () => {
  await using _vault = emptyVault();
  const take = keepTake();
  take.save(0, new Blob(["live"]));
  await settled();
  let first: unknown = "waiting";
  const claims = [claim(), claim()];
  void claims[0]!.then((found) => (first = found));
  await settled();
  expect(first).toBe("waiting");
  take.release();
  const winner = await claims[0]!;
  expect(await texts(winner!.parts)).toEqual(["live"]);
  await winner!.discard();
  expect(await claims[1]!).toBeNull();
});

it("offers nothing for a finished take, also when a save comes late", async () => {
  await using _vault = emptyVault();
  const take = keepTake();
  take.save(0, new Blob(["done"]));
  await take.discard();
  take.save(0, new Blob(["late"]));
  await settled();
  expect(await claim()).toBeNull();
});
