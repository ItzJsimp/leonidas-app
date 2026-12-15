import { expect, it, vi } from "vite-plus/test";
import { voiceTake } from "./voiceTake";

it("joins the parts in spoken order, also when a later part finishes first", async () => {
  const waits = [20, 0, 5];
  const take = voiceTake(async (part) => {
    await new Promise((done) => setTimeout(done, waits.shift()));
    return part.text();
  });
  for (const words of ["one ", "", "three"]) take.add(new Blob([words]));
  expect(await take.text()).toBe("one three");
});

it("sends only the failed part again on a retry", async () => {
  let online = false;
  const transcribe = vi.fn(async (part: Blob) => {
    const words = await part.text();
    if (words === "two" && !online) throw new Error("offline");
    return words;
  });
  const take = voiceTake(transcribe);
  for (const words of ["one", "two", "three"]) take.add(new Blob([words]));
  await expect(take.text()).rejects.toThrow("offline");
  expect(transcribe).toHaveBeenCalledTimes(3);
  online = true;
  expect(await take.text()).toBe("one two three");
  expect(transcribe).toHaveBeenCalledTimes(4);
});
