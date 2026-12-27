import { describe, expect, it } from "@effect/vitest";

import { makeReleaseControl } from "./releaseControl.ts";

const fakeGh = (paused: string) => {
  const calls: string[] = [];
  const gh = async (args: ReadonlyArray<string>) => {
    calls.push(args.join(" "));
    if (args[0] === "variable" && args[1] === "get") return paused;
    if (args[0] === "release") return '[{"tagName":"v1.0.0"}]';
    if (args[0] === "api") return "4\n";
    return "";
  };
  return { gh, calls };
};

describe("makeReleaseControl", () => {
  it("sets the pause flag on pause and resume", async () => {
    const { gh, calls } = fakeGh("true");
    const control = makeReleaseControl(gh);
    await control("pause");
    await control("resume");
    expect(calls.filter((c) => c.startsWith("variable set"))).toEqual([
      expect.stringContaining("RELEASE_PAUSED --body true"),
      expect.stringContaining("RELEASE_PAUSED --body false"),
    ]);
  });

  it("asks the release batch to decide only on ship_now", async () => {
    const { gh, calls } = fakeGh("false");
    const control = makeReleaseControl(gh);
    await control("status");
    expect(calls.some((c) => c.startsWith("workflow run"))).toBe(false);
    await control("ship_now");
    expect(calls.filter((c) => c.startsWith("workflow run"))).toEqual([
      expect.stringContaining("release-batch.yml"),
    ]);
  });

  it("reports the flag and the commits waiting", async () => {
    const result = await makeReleaseControl(fakeGh("true").gh)("status");
    expect(result).toMatchObject({ paused: true, waiting: 4 });
  });
});
