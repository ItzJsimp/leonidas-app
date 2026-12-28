import { VOICE_MAX_AUDIO_BYTES } from "@t3tools/contracts";

/** A 0 to 1 loudness read for the level bars. It reads 0 where the browser has no Web Audio. */
function meterFor(stream: MediaStream) {
  try {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    return {
      level: () => {
        analyser.getByteTimeDomainData(samples);
        let peak = 0;
        for (const sample of samples) peak = Math.max(peak, Math.abs(sample - 128));
        return peak / 128;
      },
      close: () => void context.close().catch(() => {}),
    };
  } catch {
    return { level: () => 0, close: () => {} };
  }
}

/** Speech-grade bitrate: small uploads on a phone connection. */
const VOICE_BITS_PER_SECOND = 32_000;

/** Keeps a phone from locking itself in the middle of a take. Best effort: some browsers refuse. */
function holdScreenAwake() {
  let lock: WakeLockSentinel | undefined;
  let released = false;
  const drop = (held: WakeLockSentinel) => void held.release().catch(() => {});
  void globalThis.navigator?.wakeLock
    ?.request("screen")
    .then((held) => (released ? drop(held) : void (lock = held)))
    .catch(() => {});
  return () => {
    released = true;
    if (lock) drop(lock);
  };
}

/** A phone suspends the mic of a hidden page, so the take ends there and keeps what it heard. */
function stopWhenPhoneHidesPage(stop: () => void) {
  if (!globalThis.window?.matchMedia?.("(pointer: coarse)").matches) return () => {};
  const onChange = () => {
    if (document.visibilityState === "hidden") stop();
  };
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/** A long take is cut into parts of about 4 minutes, so no take reaches the upload limit. */
const PART_MS = 4 * 60_000;
/** After PART_MS the cut waits this long for a pause, so it does not split a word. */
const PART_GRACE_MS = 30_000;
const PART_BYTES = VOICE_MAX_AUDIO_BYTES / 2;
const QUIET_LEVEL = 0.04;
const CHECK_MS = 100;

/**
 * One recording with no time limit. `onPart` gets each finished part while the take goes on, and
 * `result` gives the last one. `onChunk` gets each second of audio at once, so the caller can save it
 * before the take ends. Both completion and cancellation release the microphone.
 */
export function recordVoice(
  stream: MediaStream,
  onPart: (part: Blob) => void = () => {},
  onChunk: (part: number, chunk: Blob) => void = () => {},
) {
  const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((type) =>
    MediaRecorder.isTypeSupported(type),
  );
  const releaseMic = () => stream.getTracks().forEach((track) => track.stop());
  let parts = 0;
  const openPart = () => {
    const recorder = new MediaRecorder(stream, {
      ...(mimeType ? { mimeType } : {}),
      audioBitsPerSecond: VOICE_BITS_PER_SECOND,
    });
    return { recorder, index: parts++, chunks: [] as Blob[], bytes: 0, startedAt: Date.now() };
  };
  let part: ReturnType<typeof openPart>;
  try {
    part = openPart();
  } catch (error) {
    releaseMic();
    throw error;
  }
  const meter = meterFor(stream);
  let cancelled = false;
  let ended = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    if (ended) return;
    ended = true;
    if (part.recorder.state === "recording") part.recorder.stop();
  };
  let releaseScreen = () => {};
  let unwatchPage = () => {};
  const result = new Promise<Blob | null>((resolve, reject) => {
    const release = () => {
      ended = true;
      clearInterval(timer);
      releaseScreen();
      unwatchPage();
      meter.close();
      releaseMic();
    };
    const listen = (current: typeof part) => {
      const { recorder } = current;
      const detach = () => {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.onerror = null;
      };
      recorder.ondataavailable = ({ data }) => {
        if (cancelled) return;
        current.bytes += data.size;
        current.chunks.push(data);
        onChunk(current.index, data);
      };
      const finish = () => {
        detach();
        const blob = cancelled ? null : new Blob(current.chunks, { type: recorder.mimeType });
        current.chunks = [];
        if (current !== part) {
          if (blob) onPart(blob);
          return;
        }
        release();
        resolve(blob);
      };
      recorder.onerror = () => {
        // An unplugged microphone must not cost the words said before it.
        if (current.bytes > 0) return finish();
        cancelled = true;
        detach();
        release();
        reject(new Error("The microphone stopped. Check its connection and try again."));
      };
      recorder.onstop = finish;
      recorder.start(1000);
    };
    /** The next part starts before the old one stops, so no sound is lost between them. */
    const cut = () => {
      const old = part;
      try {
        const next = openPart();
        listen(next);
        part = next;
      } catch {
        // The browser refused a second recorder: the current part goes on.
        old.startedAt = Date.now();
        return;
      }
      old.recorder.stop();
    };
    try {
      listen(part);
    } catch (error) {
      release();
      reject(error);
      return;
    }
    releaseScreen = holdScreenAwake();
    unwatchPage = stopWhenPhoneHidesPage(stop);
    timer = setInterval(() => {
      if (ended) return;
      const age = Date.now() - part.startedAt;
      const due = age >= PART_MS && meter.level() < QUIET_LEVEL;
      if (due || age >= PART_MS + PART_GRACE_MS || part.bytes >= PART_BYTES) cut();
    }, CHECK_MS);
  });
  return {
    result,
    level: meter.level,
    stop,
    cancel: () => {
      cancelled = true;
      stop();
    },
  };
}

export function voiceAudioBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("The recording could not be read. Try again."));
    reader.readAsDataURL(blob);
  });
}
