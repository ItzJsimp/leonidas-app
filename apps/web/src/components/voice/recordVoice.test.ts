import { afterEach, expect, it, vi } from "vite-plus/test";
import { VOICE_MAX_AUDIO_BYTES } from "@t3tools/contracts";
import { recordVoice } from "./recordVoice";

class Recorder {
  static isTypeSupported() {
    return true;
  }
  static current: Recorder;
  state = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    Recorder.current = this;
  }
  start() {
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["complete take"]) });
    this.onstop?.();
  }
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it("releases tracks and timers across ten recordings", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("MediaRecorder", Recorder);
  const stop = vi.fn();
  const stream = { getTracks: () => [{ stop }] } as unknown as MediaStream;
  for (let index = 0; index < 10; index++) {
    const session = recordVoice(stream);
    session.stop();
    expect(await (await session.result)?.text()).toBe("complete take");
    expect(vi.getTimerCount()).toBe(0);
    expect(Recorder.current.ondataavailable).toBeNull();
  }
  expect(stop).toHaveBeenCalledTimes(10);
});
it("discards cancelled audio and releases the microphone", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("MediaRecorder", Recorder);
  const stop = vi.fn();
  const session = recordVoice({ getTracks: () => [{ stop }] } as unknown as MediaStream);
  session.cancel();
  expect(await session.result).toBeNull();
  expect(stop).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
it("reads a level of 0 when the browser has no Web Audio", () => {
  vi.stubGlobal("MediaRecorder", Recorder);
  const session = recordVoice({ getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream);
  expect(session.level()).toBe(0);
  session.cancel();
});
it("reads the loudest sample and closes the audio context on release", async () => {
  vi.stubGlobal("MediaRecorder", Recorder);
  const close = vi.fn(() => Promise.resolve());
  vi.stubGlobal(
    "AudioContext",
    class {
      createAnalyser() {
        return {
          fftSize: 0,
          getByteTimeDomainData: (samples: Uint8Array) => samples.fill(128).set([192, 100]),
        };
      }
      createMediaStreamSource() {
        return { connect: vi.fn() };
      }
      close = close;
    },
  );
  const session = recordVoice({ getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream);
  expect(session.level()).toBe(0.5);
  session.stop();
  await session.result;
  expect(close).toHaveBeenCalledTimes(1);
});
it("records past ten minutes and gives every part, each one under the upload limit", async () => {
  vi.useFakeTimers();
  let live = 0;
  let most = 0;
  let count = 0;
  let bitrate = 0;
  vi.stubGlobal(
    "MediaRecorder",
    class extends Recorder {
      readonly name = `part ${++count}`;
      constructor(_stream?: unknown, options?: MediaRecorderOptions) {
        super();
        bitrate = options?.audioBitsPerSecond ?? 0;
      }
      override start() {
        super.start();
        most = Math.max(most, ++live);
      }
      override stop() {
        live--;
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob([this.name]) });
        this.onstop?.();
      }
    },
  );
  const stopTrack = vi.fn();
  const parts: Blob[] = [];
  const session = recordVoice(
    { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream,
    (part) => parts.push(part),
  );
  vi.advanceTimersByTime(30 * 60_000);
  expect(stopTrack).not.toHaveBeenCalled();
  session.stop();
  const last = await session.result;
  const names = await Promise.all([...parts, last!].map((part) => part.text()));
  expect(names).toEqual(names.map((_, index) => `part ${index + 1}`));
  expect(names.length).toBeGreaterThanOrEqual(6);
  // Old and new overlap at a cut, so no sound is lost.
  expect(most).toBe(2);
  expect((bitrate / 8) * 270).toBeLessThan(VOICE_MAX_AUDIO_BYTES);
  expect(vi.getTimerCount()).toBe(0);
  expect(stopTrack).toHaveBeenCalledOnce();
});
it("keeps the screen awake, and keeps the audio when a phone hides the page", async () => {
  vi.stubGlobal("MediaRecorder", Recorder);
  const release = vi.fn(async () => {});
  vi.stubGlobal("navigator", { wakeLock: { request: async () => ({ release }) } });
  vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  const remove = vi.spyOn(page, "removeEventListener");
  vi.stubGlobal("document", page);
  const session = recordVoice({ getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream);
  await Promise.resolve();
  await Promise.resolve();
  page.visibilityState = "hidden";
  page.dispatchEvent(new Event("visibilitychange"));
  expect(await (await session.result)?.text()).toBe("complete take");
  expect(release).toHaveBeenCalledOnce();
  expect(remove).toHaveBeenCalledOnce();
});
it("hands over each chunk at once, and keeps the audio when the microphone fails", async () => {
  vi.stubGlobal("MediaRecorder", Recorder);
  const chunks: Array<[number, Blob]> = [];
  const session = recordVoice(
    { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream,
    () => {},
    (part, chunk) => chunks.push([part, chunk]),
  );
  const first = new Blob(["first second"]);
  Recorder.current.ondataavailable?.({ data: first });
  expect(chunks).toEqual([[0, first]]);
  Recorder.current.onerror?.();
  expect(await (await session.result)?.text()).toBe("first second");
});
