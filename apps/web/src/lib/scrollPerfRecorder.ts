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
  // Chrome long-animation-frame data: names the script, or the style and paint work, behind a slow frame.
  readonly slowFrames: SlowFrameSummary;
}

export interface SlowFrame {
  readonly durationMs: number;
  readonly styleLayoutMs: number;
  readonly renderMs: number;
  readonly scripts: ReadonlyArray<{
    readonly durationMs: number;
    readonly invoker: string;
    readonly functionName: string;
    readonly file: string;
  }>;
}

export interface SlowFrameSummary {
  readonly count: number;
  readonly totalMs: number;
  readonly scriptMs: number;
  readonly styleLayoutMs: number;
  readonly renderMs: number;
  readonly worst: ReadonlyArray<SlowFrame>;
}

export function summarizeSlowFrames(frames: ReadonlyArray<SlowFrame>): SlowFrameSummary {
  const sum = (pick: (frame: SlowFrame) => number) =>
    frames.reduce((total, frame) => total + pick(frame), 0);
  return {
    count: frames.length,
    totalMs: sum((frame) => frame.durationMs),
    scriptMs: sum((frame) => frame.scripts.reduce((total, script) => total + script.durationMs, 0)),
    styleLayoutMs: sum((frame) => frame.styleLayoutMs),
    renderMs: sum((frame) => frame.renderMs),
    worst: frames.toSorted((a, b) => b.durationMs - a.durationMs).slice(0, 5),
  };
}

export function summarizeFrames(
  gaps: ReadonlyArray<number>,
  tasks: ReadonlyArray<{ durationMs: number; atMs: number }>,
  durationMs: number,
  slowFrames: ReadonlyArray<SlowFrame> = [],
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
    slowFrames: summarizeSlowFrames(slowFrames),
  };
}

interface ActiveRecording {
  readonly startedAt: number;
  readonly gaps: number[];
  readonly tasks: Array<{ durationMs: number; atMs: number }>;
  readonly slowFrames: SlowFrame[];
  observers: PerformanceObserver[];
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
    slowFrames: [],
    observers: [],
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
    recording.observers.push(observer);
  } catch {
    // shortcut: long task API missing, frame gaps still recorded
  }
  try {
    const frameObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        // LoAF entries are not in the TS DOM lib yet.
        const frame = entry as unknown as {
          duration: number;
          startTime: number;
          styleAndLayoutStart: number;
          renderStart: number;
          scripts: ReadonlyArray<{
            duration: number;
            invoker: string;
            sourceFunctionName: string;
            sourceURL: string;
          }>;
        };
        const end = frame.startTime + frame.duration;
        recording.slowFrames.push({
          durationMs: Math.round(frame.duration),
          styleLayoutMs: frame.styleAndLayoutStart
            ? Math.round(end - frame.styleAndLayoutStart)
            : 0,
          renderMs: frame.renderStart ? Math.round(end - frame.renderStart) : 0,
          scripts: frame.scripts.map((script) => ({
            durationMs: Math.round(script.duration),
            invoker: script.invoker,
            functionName: script.sourceFunctionName,
            file: script.sourceURL.split("/").pop() ?? "",
          })),
        });
      }
    });
    frameObserver.observe({ type: "long-animation-frame", buffered: false });
    recording.observers.push(frameObserver);
  } catch {
    // shortcut: long-animation-frame needs Chrome 123 or newer, the report then shows zero slow frames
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
  for (const observer of recording.observers) observer.disconnect();
  return summarizeFrames(
    recording.gaps,
    recording.tasks,
    performance.now() - recording.startedAt,
    recording.slowFrames,
  );
}
