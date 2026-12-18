/**
 * Pure helpers for the Performance switch (ADR-0108). Every number is rounded or put in a
 * coarse bucket here, so no exact hardware or screen detail can leave the machine.
 */

type Step = readonly [limit: number, label: string];

function pick(value: number | undefined, steps: readonly Step[], last: string): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return "unknown";
  return steps.find(([limit]) => value <= limit)?.[1] ?? last;
}

export interface HardwareReading {
  readonly cores?: number | undefined;
  readonly memoryGb?: number | undefined;
  readonly screenWidth?: number | undefined;
  readonly pixelRatio?: number | undefined;
}

/** Coarse hardware and display groups added to every Performance event. */
export function environmentBuckets(reading: HardwareReading): Record<string, string> {
  return {
    cores_bucket: pick(
      reading.cores,
      [
        [2, "2_or_less"],
        [4, "4"],
        [8, "8"],
        [12, "12"],
      ],
      "16_plus",
    ),
    memory_bucket: pick(
      reading.memoryGb,
      [
        [2, "2_or_less"],
        [4, "4"],
      ],
      "8_plus",
    ),
    screen_bucket: pick(
      reading.screenWidth,
      [
        [799, "under_800"],
        [1279, "800_1279"],
        [1919, "1280_1919"],
        [2559, "1920_2559"],
      ],
      "2560_plus",
    ),
    dpr_bucket: pick(
      reading.pixelRatio,
      [
        [1, "1"],
        [1.5, "1_5"],
        [2, "2"],
      ],
      "3_plus",
    ),
  };
}

/** The four keys `environmentBuckets` makes. Anything else is dropped before sending. */
export const ENVIRONMENT_BUCKET_KEYS = [
  "cores_bucket",
  "memory_bucket",
  "screen_bucket",
  "dpr_bucket",
] as const;

export function readHardware(): HardwareReading {
  const nav = globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined;
  return {
    cores: nav?.hardwareConcurrency,
    memoryGb: nav?.deviceMemory,
    screenWidth: globalThis.screen?.width,
    pixelRatio: globalThis.devicePixelRatio,
  };
}

export interface StartupReading {
  readonly domContentLoadedEventEnd?: number | undefined;
  readonly loadEventEnd?: number | undefined;
  readonly firstContentfulPaint?: number | undefined;
}

/** Start-up timings in whole milliseconds. `ms` is the load time, the number the cap ranks. */
export function startupTimings(reading: StartupReading): Record<string, number> | null {
  const dom = reading.domContentLoadedEventEnd ?? 0;
  const load = reading.loadEventEnd ?? 0;
  const paint = reading.firstContentfulPaint ?? 0;
  const ms = load > 0 ? load : dom;
  if (ms <= 0) return null;
  return {
    ms,
    ms_dom_ready: dom,
    ...(paint > 0 ? { ms_first_paint: paint } : {}),
  };
}

/** Long tasks (50 ms or more) seen while the window was visible. */
export function smoothnessSummary(
  taskDurationsMs: readonly number[],
  visibleSeconds: number,
): Record<string, number> {
  const longest = taskDurationsMs.reduce((max, ms) => Math.max(max, ms), 0);
  return {
    seconds: visibleSeconds,
    long_tasks: taskDurationsMs.length,
    ms: longest,
    longest_task_ms: longest,
  };
}

/** JS heap in 50 MB steps and DOM node count in steps of 500. */
export function resourceSample(
  heapBytes: number | undefined,
  domNodes: number,
): Record<string, number> | null {
  if (typeof heapBytes !== "number" || !Number.isFinite(heapBytes)) return null;
  return {
    heap_mb: Math.round(heapBytes / 1_048_576 / 50) * 50,
    dom_nodes: Math.round(domNodes / 500) * 500,
  };
}
