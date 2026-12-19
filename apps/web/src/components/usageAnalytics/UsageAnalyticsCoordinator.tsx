import { useLocation } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { useClientSettings, useClientSettingsHydrationStatus } from "../../hooks/useSettings";
import { sendEssentialPing } from "../../lib/usageAnalytics/essentialPing";
import { sendUsageEvent } from "../../lib/usageAnalytics/sendUsageEvent";
import { useUsageAnalyticsStore } from "../../lib/usageAnalytics/usageAnalyticsStore";
import { daysSince, featureIdFromPathname } from "../../lib/usageAnalytics/usageEvents";
import { cohortDue, createRageDetector } from "../../lib/usageAnalytics/usageSignals";
import { APP_VERSION } from "../../branding";
import { useEnvironmentProviders, usePrimaryEnvironmentId } from "../../state/environments";
import { useEnvironmentQuery } from "../../state/query";
import { aiosUsageShapeQuery } from "../../state/taskBoard";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { UsageAnalyticsConsentDialog } from "./UsageAnalyticsConsentDialog";
import { useTeachStatusStore } from "../../teach/teachStatus";
import { useTipHoldStore } from "../../teach/tipHold";
import { useTourStore } from "../../teach/tourStore";
import { usePerformanceTelemetry } from "./usePerformanceTelemetry";
import { PerformanceConsentDialog } from "./PerformanceConsentDialog";
import { shouldAskUsageConsent } from "./usageConsentGate";

// ?internal=1 marks this install as the owner's own (no events leave it); ?internal=0 clears it.
// Read at load, before the router can drop the query.
const internalParam =
  typeof window === "undefined"
    ? null
    : new URLSearchParams(window.location.search).get("internal");
if (internalParam === "1" || internalParam === "0") {
  useUsageAnalyticsStore.getState().setInternal(internalParam === "1");
}

/** Sends the five core usage events once the user has said Yes. */
export function UsageAnalyticsCoordinator() {
  const consent = useUsageAnalyticsStore((state) => state.consent);
  const performanceConsent = useUsageAnalyticsStore((state) => state.performanceConsent);
  const pathname = useLocation({ select: (location) => location.pathname });
  const hydrated = useClientSettingsHydrationStatus() === "ready";
  const onboardingCompletedAt = useClientSettings((settings) => settings.onboardingCompletedAt);
  const lastFeature = useRef<string | null>(null);
  const environmentId = usePrimaryEnvironmentId();
  const { scope, scopeReady } = useActiveAiosWorkspace();
  const aiosShape = useEnvironmentQuery(
    consent === "granted" && environmentId && scopeReady
      ? aiosUsageShapeQuery({ environmentId, input: scope })
      : null,
  ).data;
  const aiosShapeSent = useRef(false);
  const providersSent = useRef(false);
  const providersByEnvironment = useEnvironmentProviders();
  const connectedDrivers = (environmentId ? providersByEnvironment.get(environmentId) : undefined)
    ?.filter((provider) => provider.enabled && provider.installed)
    .map((provider) => String(provider.driver));

  // providers_connected: driver kinds from a fixed list, once per launch.
  useEffect(() => {
    if (consent !== "granted" || providersSent.current || !connectedDrivers?.length) return;
    providersSent.current = true;
    sendUsageEvent("providers_connected", { providers: connectedDrivers });
  }, [consent, connectedDrivers]);

  // ui_element_clicked: only elements tagged data-usage-id and listed in the allowlist.
  useEffect(() => {
    if (consent !== "granted") return;
    const isRage = createRageDetector();
    const onClick = (event: MouseEvent) => {
      if (isRage(event.timeStamp, event.clientX, event.clientY) && lastFeature.current) {
        sendUsageEvent("rage_click", { feature: lastFeature.current });
      }
      const tagged = (event.target as Element | null)?.closest?.("[data-usage-id]");
      const element = tagged?.getAttribute("data-usage-id");
      if (element) sendUsageEvent("ui_element_clicked", { element });
    };
    document.addEventListener("click", onClick, { capture: true, passive: true });
    return () => document.removeEventListener("click", onClick, { capture: true });
  }, [consent]);

  // aios_shape: counts only, once per launch.
  useEffect(() => {
    if (consent !== "granted" || aiosShape === null || aiosShapeSent.current) return;
    aiosShapeSent.current = true;
    sendUsageEvent("aios_shape", {
      aios_detected: aiosShape.aiosDetected ? 1 : 0,
      skills_count: aiosShape.skillsCount,
      task_cards_count: aiosShape.taskCardsCount,
      memory_files_present: aiosShape.memoryFilesPresent ? 1 : 0,
    });
  }, [consent, aiosShape]);

  // Essential ping: once per launch, before the effect below marks this session open. A build
  // without VITE_ESSENTIAL_PING=on sends nothing. It only knows a crash for users who allow events.
  useEffect(() => {
    sendEssentialPing(useUsageAnalyticsStore.getState().sessionOpen);
  }, []);

  // install_first_run and app_opened: once per consented launch. The crash check also runs
  // for a user who allows only Performance; sendUsageEvent drops each event the user did not allow.
  usePerformanceTelemetry(performanceConsent === "granted");
  const anyConsent = consent === "granted" || performanceConsent === "granted";
  useEffect(() => {
    if (!anyConsent) return;
    const state = useUsageAnalyticsStore.getState();
    if (state.consent === "granted" && !state.firstRunSent) {
      sendUsageEvent("install_first_run");
      state.markFirstRunSent();
    }
    // A session that never closed, or a new version, tells us about crashes and updates.
    if (state.sessionOpen) sendUsageEvent("crash");
    if (state.lastAppVersion !== "" && state.lastAppVersion !== APP_VERSION) {
      sendUsageEvent("update_installed");
    }
    state.setLastAppVersion(APP_VERSION);
    state.setSessionOpen(true);
    const closeSession = () => useUsageAnalyticsStore.getState().setSessionOpen(false);
    window.addEventListener("pagehide", closeSession);
    const daysOld = daysSince(state.installedAt, Date.now());
    sendUsageEvent("app_opened", {
      days_since_install: daysOld,
      launch_count: state.countLaunch(),
    });
    // Only a Yes to Usage may use up a cohort, so a later Yes still counts.
    const cohort = state.consent === "granted" ? cohortDue(daysOld, state.cohortsSent) : null;
    if (cohort !== null) {
      state.markCohortSent(cohort);
      sendUsageEvent("cohort_return", { day: cohort });
    }
    return () => window.removeEventListener("pagehide", closeSession);
  }, [anyConsent]);

  // session_duration: visible seconds, sent each time the window is hidden or closed.
  useEffect(() => {
    if (consent !== "granted") return;
    let visibleSince: number | null = document.visibilityState === "visible" ? Date.now() : null;
    const flush = () => {
      if (visibleSince === null) return;
      sendUsageEvent("session_duration", { seconds: (Date.now() - visibleSince) / 1000 });
      visibleSince = null;
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
      else visibleSince ??= Date.now();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [consent]);

  // setup_completed: time from first launch to the end of the welcome wizard.
  useEffect(() => {
    if (consent !== "granted" || !hydrated || onboardingCompletedAt === null) return;
    const state = useUsageAnalyticsStore.getState();
    if (state.setupSent) return;
    const finishedAt = Date.parse(String(onboardingCompletedAt));
    if (Number.isFinite(finishedAt)) {
      state.markSetupSent(finishedAt);
      sendUsageEvent("setup_completed", {
        seconds_to_setup: (finishedAt - state.installedAt) / 1000,
      });
    } else state.markSetupSent(Date.now());
  }, [consent, hydrated, onboardingCompletedAt]);

  // feature_used: one event when the user moves to a different area of the app.
  useEffect(() => {
    if (consent !== "granted") return;
    const feature = featureIdFromPathname(pathname);
    if (feature === null || feature === lastFeature.current) return;
    lastFeature.current = feature;
    sendUsageEvent("feature_used", { feature });
    if (useUsageAnalyticsStore.getState().markFeatureSeen(feature)) {
      sendUsageEvent("feature_first_use", { feature });
    }
  }, [consent, pathname]);

  const teachReady = useTeachStatusStore((state) => state.ready);
  const tourStatus = useTourStore((state) => state.status);
  const tourRunning = useTourStore((state) => state.running);
  const holds = useTipHoldStore((state) => state.holds);
  const ask = shouldAskUsageConsent({
    consent,
    hydrated,
    onboardingCompletedAt: onboardingCompletedAt === null ? null : String(onboardingCompletedAt),
    tourEnded: teachReady && tourStatus === "done" && !tourRunning,
    teachingOpen: holds > 0,
  });
  if (ask) return <UsageAnalyticsConsentDialog />;
  // The Performance question follows the Usage question, never beside it.
  const askPerformance =
    consent !== "unknown" &&
    shouldAskUsageConsent({
      consent: performanceConsent,
      hydrated,
      onboardingCompletedAt: onboardingCompletedAt === null ? null : String(onboardingCompletedAt),
      tourEnded: teachReady && tourStatus === "done" && !tourRunning,
      teachingOpen: holds > 0,
    });
  return askPerformance ? <PerformanceConsentDialog /> : null;
}
