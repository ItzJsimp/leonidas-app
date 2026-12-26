import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { useRailItems } from "~/components/twoState/useRailItems";
import { useTwoStateStore } from "~/components/twoState/twoStateStore";
import { useClientSettings, useClientSettingsHydrationStatus } from "~/hooks/useSettings";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { sendUsageEvent } from "~/lib/usageAnalytics/sendUsageEvent";
import {
  EMPTY_SETUP_STATE,
  SETUP_STATE_STORAGE_KEY,
  SetupStateSchema,
} from "~/onboarding/setupState.logic";

import { fillAi, guideName } from "./guides";
import { SpotlightFrame, SpotlightQuiet } from "./Spotlight";
import { tourIsDue, tourShouldArm, tourStopsFor, TOUR_LAST_TAB, type TourStop } from "./tour.logic";
import { useTeachStatusStore } from "./teachStatus";
import { useTeachStatusSync } from "./useTeachStatusSync";
import { useTourStore } from "./tourStore";
import { useHoldTips } from "./tipHold";
import { useAiName } from "./useAiName";

const FIND_TRIES = 4;

/** The rail tab of a stop, or null when the rail is not on screen (a phone keeps it in a menu). */
function useStopRect(stop: TourStop | undefined): DOMRect | null {
  // The rect carries its tab id, so a rect of the last stop never shows on the next one.
  const [found, setFound] = useState<{ readonly id: string; readonly rect: DOMRect } | null>(null);
  const id = stop?.item.id;
  const group = stop?.item.group;
  useEffect(() => {
    if (!id) return;
    // In the one-column window a tab that is not pinned sits behind More.
    const findNode = () =>
      document.querySelector(`[data-rail-item="${id}"]`) ??
      document.querySelector('[data-rail-item="more"]');
    let frame = 0;
    let tries = 0;
    const find = () => {
      const node = findNode();
      node?.scrollIntoView({ block: "nearest" });
      const box = node?.getBoundingClientRect();
      if (box && box.width > 0) return setFound({ id, rect: box });
      // A closed heading hides its tabs. Open it, so the tab is there to light up.
      const railShown = document.querySelector("[data-rail-item]") !== null;
      if (railShown && tries === 0 && group) useTwoStateStore.getState().setRailGroup(group, true);
      tries += 1;
      if (tries < FIND_TRIES) frame = requestAnimationFrame(find);
    };
    // One frame later, so the tab has been laid out.
    frame = requestAnimationFrame(find);
    const follow = () => {
      const box = findNode()?.getBoundingClientRect();
      if (box && box.width > 0) setFound({ id, rect: box });
    };
    window.addEventListener("resize", follow);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", follow);
    };
  }, [id, group]);
  return found && found.id === id ? found.rect : null;
}

/**
 * One spotlight stop per main tab. Next moves on. Skip and Esc end it. The last button ends it too.
 * Every way out calls `onEnd`, so the host can open the Automations page.
 */
export function TourCards({
  stops,
  onEnd,
}: {
  readonly stops: readonly TourStop[];
  readonly onEnd: (how: "finished" | "skipped", stopsSeen: number) => void;
}) {
  const [index, setIndex] = useState(0);
  const nextRef = useRef<HTMLButtonElement>(null);
  const ai = useAiName();
  const stop = stops[index];
  const rect = useStopRect(stop);
  useHoldTips(true);
  if (!stop) return null;
  const last = index === stops.length - 1;
  const skip = () => onEnd("skipped", index + 1);
  const next = () => (last ? onEnd("finished", stops.length) : setIndex(index + 1));
  return (
    <SpotlightFrame rect={rect} onClose={skip} onHole={next} initialFocus={nextRef}>
      <DialogPrimitive.Title className="text-base font-semibold">
        {guideName(stop.guide, ai)}
      </DialogPrimitive.Title>
      <DialogPrimitive.Description className="text-sm">
        {fillAi(stop.guide.line, ai)}
      </DialogPrimitive.Description>
      <div
        role="img"
        aria-label={`Step ${index + 1} of ${stops.length}`}
        className="mt-1 flex gap-1"
      >
        {stops.map((entry, position) => (
          <i
            key={entry.item.id}
            className={`h-[3px] flex-1 rounded-full ${position <= index ? "bg-foreground" : "bg-border"}`}
          />
        ))}
      </div>
      <Button ref={nextRef} className="mt-1 w-full" onClick={next}>
        {last && stop.item.id === TOUR_LAST_TAB ? "Pick your first job" : last ? "Done" : "Next"}
      </Button>
      <SpotlightQuiet onClick={skip}>Skip</SpotlightQuiet>
    </SpotlightFrame>
  );
}

/**
 * Starts the first-launch tour once, right after setup, and runs it. Help starts it again.
 * Setup arms the tour. A profile that finished setup earlier, with no saved tour mark, is armed once.
 */
export function FirstLaunchTour() {
  const status = useTourStore((state) => state.status);
  const running = useTourStore((state) => state.running);
  const start = useTourStore((state) => state.start);
  const stop = useTourStore((state) => state.stop);
  const pathname = useLocation({ select: (location) => location.pathname });
  const navigate = useNavigate();
  const [, setSetup] = useLocalStorage(
    SETUP_STATE_STORAGE_KEY,
    EMPTY_SETUP_STATE,
    SetupStateSchema,
  );
  const stops = tourStopsFor(useRailItems().main);
  useTeachStatusSync();
  const ready = useTeachStatusStore((state) => state.ready);
  const tourRecorded = useTeachStatusStore((state) => state.record.items.tour !== undefined);
  const hydrated = useClientSettingsHydrationStatus() === "ready";
  const onboardingCompletedAt = useClientSettings((settings) => settings.onboardingCompletedAt);

  const arm = useTourStore((state) => state.arm);
  const shouldArm = tourShouldArm({
    status,
    ready,
    tourRecorded,
    onboardingCompletedAt:
      hydrated && onboardingCompletedAt !== null ? String(onboardingCompletedAt) : null,
  });
  useEffect(() => {
    if (shouldArm) arm();
  }, [shouldArm, arm]);

  const due = tourIsDue({ status, ready, pathname });
  useEffect(() => {
    if (due && !running) start();
  }, [due, running, start]);

  if (!running || stops.length === 0) return null;
  return (
    <TourCards
      stops={stops}
      onEnd={(how, stopsSeen) => {
        stop();
        setSetup((current) => (current.tourSeen ? current : { ...current, tourSeen: true }));
        sendUsageEvent(how === "finished" ? "tour_finished" : "tour_skipped", {
          stops_seen: stopsSeen,
        });
        if (stops.some((entry) => entry.item.id === TOUR_LAST_TAB)) {
          void navigate({ to: "/automations" });
        }
      }}
    />
  );
}
