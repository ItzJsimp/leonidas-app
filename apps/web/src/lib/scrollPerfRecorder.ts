// Records frame gaps and long main-thread tasks so scroll lag can be measured in the app.
// A smooth frame is about 16 ms. A frame gap over 33 ms is a visible stutter.

export interface ScrollPerfReport {
  readonly durationMs: number;
  readonly frames: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly maxMs: number;
  readonly framesOver33Ms: number;
  readonly framesOver100Ms: number;
  readonly longTasks: number;
  readonly longTaskTotalMs: number;
  readonly worstLongTasks: ReadonlyArray<{ readonly durationMs: number; readonly atMs: number }>;
}

export function summarizeFrames(
  gaps: ReadonlyArray<number>,
  tasks: ReadonlyArray<{ durationMs: number; atMs: number }>,
  durationMs: number,
): ScrollPerfReport {
  const sorted = [...gaps].toSorted((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0;
  return {
    durationMs: Math.round(durationMs),
    frames: gaps.length,
    p50Ms: at(0.5),
    p95Ms: at(0.95),
    maxMs: sorted.at(-1) ?? 0,
    framesOver33Ms: gaps.filter((gap) => gap > 33).length,
    framesOver100Ms: gaps.filter((gap) => gap > 100).length,
    longTasks: tasks.length,
    longTaskTotalMs: tasks.reduce((sum, task) => sum + task.durationMs, 0),
    worstLongTasks: tasks.toSorted((a, b) => b.durationMs - a.durationMs).slice(0, 8),
  };
}

interface ActiveRecording {
  readonly startedAt: number;
  readonly gaps: number[];
  readonly tasks: Array<{ durationMs: number; atMs: number }>;
  observer: PerformanceObserver | null;
  frame: number;
}

let active: ActiveRecording | null = null;

export function isScrollPerfRecording(): boolean {
  return active !== null;
}

export function startScrollPerfRecording(): void {
  if (active) return;
  const startedAt = performance.now();
  const recording: ActiveRecording = {
    startedAt,
    gaps: [],
    tasks: [],
    observer: null,
    frame: 0,
  };
  try {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        recording.tasks.push({
          durationMs: Math.round(entry.duration),
          atMs: Math.round(entry.startTime - startedAt),
        });
      }
    });
    observer.observe({ type: "longtask", buffered: false });
    recording.observer = observer;
  } catch {
    // shortcut: long task API missing, frame gaps still recorded
  }
  let last = startedAt;
  const tick = (now: number) => {
    recording.gaps.push(Math.round(now - last));
    last = now;
    recording.frame = requestAnimationFrame(tick);
  };
  recording.frame = requestAnimationFrame(tick);
  active = recording;
}

export function stopScrollPerfRecording(): ScrollPerfReport | null {
  const recording = active;
  if (!recording) return null;
  active = null;
  cancelAnimationFrame(recording.frame);
  recording.observer?.disconnect();
  return summarizeFrames(recording.gaps, recording.tasks, performance.now() - recording.startedAt);
}
