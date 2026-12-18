import { useEffect } from "react";

import { sendUsageEvent } from "../../lib/usageAnalytics/sendUsageEvent";
import {
  resourceSample,
  smoothnessSummary,
  startupTimings,
} from "../../lib/usageAnalytics/performanceMetrics";

let startupSent = false;

function sendStartup(): void {
  if (startupSent) return;
  startupSent = true;
  const nav = performance.getEntriesByType("navigation")[0] as
    | PerformanceNavigationTiming
    | undefined;
  const paint = performance.getEntriesByName("first-contentful-paint")[0];
  const timings = startupTimings({
    domContentLoadedEventEnd: nav?.domContentLoadedEventEnd,
    loadEventEnd: nav?.loadEventEnd,
    firstContentfulPaint: paint?.startTime,
  });
  if (timings) sendUsageEvent("app_startup", timings);
}

/**
 * Performance switch: start-up time once per launch, then long tasks and memory each time the
 * window is hidden or closed. Does nothing unless `enabled`.
 */
export function usePerformanceTelemetry(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    const onLoad = () => setTimeout(sendStartup, 0);
    if (document.readyState === "complete") sendStartup();
    else window.addEventListener("load", onLoad, { once: true });

    // Counters, not a list, so a long session cannot grow memory.
    let longTaskCount = 0;
    let longestTaskMs = 0;
    let observer: PerformanceObserver | null = null;
    try {
      observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          longTaskCount += 1;
          longestTaskMs = Math.max(longestTaskMs, Math.round(entry.duration));
        }
      });
      observer.observe({ type: "longtask", buffered: true });
    } catch {
      // shortcut: browsers without the long task API send no smoothness event, add a frame probe if one matters
    }

    let visibleSince: number | null = document.visibilityState === "visible" ? Date.now() : null;
    const flush = () => {
      if (visibleSince === null) return;
      const seconds = (Date.now() - visibleSince) / 1000;
      visibleSince = null;
      sendUsageEvent("ui_smoothness", smoothnessSummary(longTaskCount, longestTaskMs, seconds));
      longTaskCount = 0;
      longestTaskMs = 0;
      const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
        ?.usedJSHeapSize;
      const sample = resourceSample(heap, document.getElementsByTagName("*").length);
      if (sample) sendUsageEvent("resource_sample", sample);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
      else visibleSince = visibleSince ?? Date.now();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("load", onLoad);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      observer?.disconnect();
      flush();
    };
  }, [enabled]);
}
