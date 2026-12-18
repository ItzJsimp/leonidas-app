import { EMPTY_TEACH_STATUS, mergeTeachStatus, type TeachStatus } from "@t3tools/contracts";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { useRepeatTipStore } from "./repeatTipStore";
import { useSpotlightStore } from "./spotlightStore";
import { startTeachStatusSync, useTeachStatusStore } from "./teachStatus";
import { tourIsDue, tourShouldArm } from "./tour.logic";
import { useTourStore } from "./tourStore";

/** A server with a device file and an AIOS copy. `null` is a file that does not exist. */
function fakeServer(device: TeachStatus | null, copy: TeachStatus | null) {
  const files = { device, copy };
  return {
    files,
    sync: async (record: TeachStatus) => {
      const merged = mergeTeachStatus(
        record,
        files.device ?? EMPTY_TEACH_STATUS,
        files.copy ?? EMPTY_TEACH_STATUS,
      );
      files.device = merged;
      if (files.copy !== null) files.copy = merged;
      return merged;
    },
  };
}

const flush = () => new Promise((done) => setTimeout(done, 20));
const done = (id: string, state: "done" | "tried" | "later" | "answered"): TeachStatus => ({
  version: 1,
  items: { [id]: { state, at: "2026-01-01T00:00:00.000Z" } },
});

/** What a fresh browser shows: empty stores, record not loaded. */
function freshBrowser() {
  useTourStore.setState({ status: "idle", running: false });
  useSpotlightStore.setState({ features: {} });
  useRepeatTipStore.setState({ questions: [], answeredKeys: [], pending: null });
  useTeachStatusStore.setState({ ready: false, record: EMPTY_TEACH_STATUS });
}

/** The tour a profile that finished setup earlier sees, from the app start. */
function tourShows(): boolean {
  const { status } = useTourStore.getState();
  const { ready, record } = useTeachStatusStore.getState();
  if (
    tourShouldArm({
      status,
      ready,
      tourRecorded: record.items.tour !== undefined,
      onboardingCompletedAt: "2026-01-01",
    })
  ) {
    useTourStore.getState().arm();
  }
  const due = tourIsDue({
    status: useTourStore.getState().status,
    ready,
    pathname: "/command-center",
  });
  if (due) useTourStore.getState().start();
  return due;
}

beforeEach(freshBrowser);

describe("teaching status record", () => {
  it("shows an existing profile the tour once, and never after a restart", async () => {
    const server = fakeServer(null, null);
    const stop = startTeachStatusSync(server.sync, 5);
    await flush();
    expect(tourShows()).toBe(true);
    await flush();
    expect(server.files.device?.items.tour?.state).toBe("done");
    stop();
    // A restart: the server file stays, the browser stores are fresh.
    freshBrowser();
    const again = startTeachStatusSync(server.sync, 5);
    await flush();
    expect(tourShows()).toBe(false);
    again();
  });

  it("shows no tour after the browser storage is cleared while the device file is present", async () => {
    const stop = startTeachStatusSync(fakeServer(done("tour", "done"), null).sync, 5);
    await flush();
    expect(tourShows()).toBe(false);
    stop();
  });

  it("reads tour, spotlight and tip status from the AIOS copy when the device file is empty", async () => {
    const copy = mergeTeachStatus(
      done("tour", "done"),
      done("spotlight:mail", "tried"),
      done("tip:abc", "answered"),
    );
    const stop = startTeachStatusSync(fakeServer(null, copy).sync, 5);
    await flush();
    expect(tourShows()).toBe(false);
    expect(useSpotlightStore.getState().features.mail).toBe("tried");
    expect(useRepeatTipStore.getState().answeredKeys).toContain("abc");
    stop();
  });

  it("saves the tour as done when it starts, so Skip, Esc and the last button all count", async () => {
    const server = fakeServer(null, null);
    const stop = startTeachStatusSync(server.sync, 5);
    await flush();
    useTourStore.getState().arm();
    useTourStore.getState().start();
    useTourStore.getState().stop(); // every way to end the tour calls stop()
    await flush();
    expect(server.files.device?.items.tour?.state).toBe("done");
    stop();
  });

  it("holds the tour back while the record loads late", async () => {
    let release: (record: TeachStatus) => void = () => {};
    const stop = startTeachStatusSync(
      () => new Promise<TeachStatus>((resolve) => (release = resolve)),
      5,
    );
    useTourStore.getState().arm();
    expect(tourShows()).toBe(false); // not loaded: no flash
    release(done("tour", "done"));
    await flush();
    expect(useTourStore.getState().status).toBe("done");
    expect(tourShows()).toBe(false);
    stop();
  });

  it("keeps the local copy when the server cannot be reached", async () => {
    useTourStore.setState({ status: "done" });
    const stop = startTeachStatusSync(async () => null, 5);
    await flush();
    expect(useTeachStatusStore.getState().ready).toBe(true);
    expect(useTeachStatusStore.getState().record.items.tour?.state).toBe("done");
    stop();
  });

  it("never goes back from tried to later", async () => {
    const stop = startTeachStatusSync(fakeServer(done("spotlight:mail", "tried"), null).sync, 5);
    useSpotlightStore.setState({ features: { mail: "later" } });
    await flush();
    expect(useSpotlightStore.getState().features.mail).toBe("tried");
    stop();
  });
});
