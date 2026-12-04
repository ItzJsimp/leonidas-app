import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { FlameIcon } from "lucide-react";

import { useCacheClock } from "../../lib/cacheAwarenessStore";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { toastManager } from "../ui/toast";
import { userErrorToastFields } from "~/lib/userErrorToast";

// A 5-minute cache costs more to ping than to rewrite, so keep-warm needs a longer one.
const MIN_TTL_MS = 30 * 60_000;
const HOUR_MS = 3_600_000;
const CHOICES = [1, 2, 4] as const;

export function keepWarmRemainingLabel(untilMs: number, nowMs: number): string {
  const minutes = Math.max(1, Math.ceil((untilMs - nowMs) / 60_000));
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}

/** Shows only when the cache lasts 30 minutes or more, or while keep-warm is already on. */
export function keepWarmVisible(untilMs: number | null, nowMs: number, ttlMs: number | undefined) {
  return (untilMs !== null && untilMs > nowMs) || (ttlMs !== undefined && ttlMs >= MIN_TTL_MS);
}

export function KeepWarmControl({
  environmentId,
  threadId,
  untilMs,
  cacheTtlMs,
  disabled,
}: {
  environmentId: EnvironmentId;
  threadId: ThreadId;
  untilMs: number | null;
  cacheTtlMs: number | undefined;
  disabled: boolean;
}) {
  const now = useCacheClock();
  const setKeepWarm = useOrchestrationCommand(threadEnvironment.setKeepWarm, {
    reportFailure: false,
  });
  if (!keepWarmVisible(untilMs, now, cacheTtlMs)) return null;
  const on = untilMs !== null && untilMs > now;
  const set = (hours: number | null) => {
    void setKeepWarm({
      environmentId,
      input: {
        threadId,
        until: hours === null ? null : new Date(now + hours * HOUR_MS).toISOString(),
      },
    }).then((result) => {
      if (result._tag === "Failure")
        toastManager.add({
          type: "error",
          title: "Could not change keep-warm",
          ...userErrorToastFields(result.cause),
        });
    });
  };
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button
            size="xs"
            variant="ghost"
            disabled={disabled}
            aria-label={on ? "Keep-warm is on" : "Keep the cache warm"}
          />
        }
      >
        <FlameIcon aria-hidden className={on ? "size-3.5 text-warning" : "size-3.5"} />
        {on ? <span>{keepWarmRemainingLabel(untilMs, now)}</span> : null}
      </MenuTrigger>
      <MenuPopup align="start">
        {CHOICES.map((hours) => (
          <MenuItem key={hours} onClick={() => set(hours)}>
            Keep warm for {hours} {hours === 1 ? "hour" : "hours"}
          </MenuItem>
        ))}
        {on ? (
          <>
            <MenuSeparator />
            <MenuItem onClick={() => set(null)}>Turn off</MenuItem>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}
