import { EyeIcon, GaugeIcon } from "lucide-react";

import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import type { ComposerBannerStackItem } from "./ComposerBannerStack";
import type { ProviderFailoverTarget } from "./providerFailover";
import type { QuotaPreflightAdvice, UsageWarning } from "./quotaPreflight";

export function usageWarningBannerItem(input: {
  readonly instanceId: string;
  readonly label: string;
  readonly warning: UsageWarning;
  readonly onDismiss: () => void;
}): ComposerBannerStackItem {
  // One banner names every window that warns, so two alerts never stack.
  const parts = [
    input.warning.session === null ? null : `5-hour usage at ${Math.round(input.warning.session)}%`,
    input.warning.weekly === null ? null : `weekly usage at ${Math.round(input.warning.weekly)}%`,
  ].filter((part) => part !== null);
  return {
    id: `usage-warning:${input.instanceId}`,
    variant: "warning",
    priority: "notice",
    icon: <GaugeIcon />,
    title: `${input.label}: ${parts.join(", ")}`,
    actions: (
      <Popover>
        <PopoverTrigger
          openOnHover
          render={
            <Button size="icon-xs" variant="ghost-muted" aria-label="About this usage warning" />
          }
        >
          <EyeIcon />
        </PopoverTrigger>
        <PopoverPopup aria-label="About this usage warning" tooltipStyle side="top">
          Warns at 75% of the 5-hour limit and 90% of the weekly limit.
        </PopoverPopup>
      </Popover>
    ),
    dismissLabel: "Dismiss",
    onDismiss: input.onDismiss,
  };
}

export function quotaPreflightBannerItem(input: {
  readonly advice: QuotaPreflightAdvice;
  readonly currentInstanceId: string;
  readonly currentLabel: string;
  readonly onUse: (target: ProviderFailoverTarget) => void;
  readonly onDismiss: () => void;
}): ComposerBannerStackItem {
  const { advice, currentInstanceId, currentLabel, onUse, onDismiss } = input;
  const { target } = advice;
  const usedPercent = advice.usedPercent === null ? null : Math.round(advice.usedPercent);
  return {
    id: `quota-preflight:${currentInstanceId}`,
    variant: "warning",
    priority: "notice",
    icon: <GaugeIcon />,
    title: `${currentLabel} is nearly out of usage`,
    description: `${usedPercent === null ? "" : `${usedPercent}% used. `}Send your next message on ${target.label} so this chat keeps going.`,
    actions: (
      <Button size="xs" variant="ghost" onClick={() => onUse(target)}>
        Use {target.label} next
      </Button>
    ),
    dismissLabel: "Dismiss",
    onDismiss,
  };
}
