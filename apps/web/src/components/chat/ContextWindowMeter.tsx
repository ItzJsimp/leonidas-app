import { useState, type ReactNode } from "react";
import { cacheStatusLabel, useCacheAwareness, useCacheActionWarning } from "./CacheAwareness";
import { Button } from "../ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import { type ContextWindowSnapshot, formatContextWindowTokens } from "~/lib/contextWindow";
import { PreviewCard, PreviewCardPopup, PreviewCardTrigger } from "../ui/preview-card";
import { usedPercentLabel } from "../../lib/usageLimitsPopover";
import {
  formatContextWindowCompactionMessage,
  formatContextWindowCost,
  contextHeadline,
  contextSeverity,
  shouldSuggestLightCopy,
} from "./ContextWindowMeter.logic";
import { ChevronRightIcon, FeatherIcon, LinkIcon, Minimize2Icon } from "lucide-react";
import { cn } from "~/lib/utils";
import { formatTpsLabel } from "./AgentVelocityMeter.logic";
import { composerFloatingLayerProps } from "./composerEventScope";
import { CacheSection, OverheadRows, SpeedSection, type ThreadTarget } from "./AgentVelocityMeter";
import type { VelocitySummary } from "./AgentVelocityMeter.logic";

const SEVERITY_COLOR = {
  normal: "var(--color-info)",
  warning: "var(--color-warning)",
  critical: "var(--color-destructive)",
} as const;

function formatPercentage(value: number | null): string | null {
  if (value === null || !Number.isFinite(value)) {
    return null;
  }
  if (value < 10) {
    return `${value.toFixed(1).replace(/\.0$/, "")}%`;
  }
  return `${Math.round(value)}%`;
}

const RING_RADIUS = 9.75;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** The context ring: blue under 40%, yellow to 69%, red from 70%. A label shows inside it. */
function ContextRing({
  usedPercentage,
  className,
  label,
}: {
  usedPercentage: number | null;
  className?: string;
  label?: string;
}) {
  const percent = Math.max(0, Math.min(100, usedPercentage ?? 0));
  const strokeWidth = label === undefined ? "3" : "2.5";
  return (
    <span className={cn("relative flex size-4 shrink-0 items-center justify-center", className)}>
      <svg
        viewBox="0 0 24 24"
        className="-rotate-90 absolute inset-0 size-full transform-gpu mx-0!"
        aria-hidden="true"
      >
        <circle
          cx="12"
          cy="12"
          r={RING_RADIUS}
          fill="none"
          className="stroke-muted-foreground/24"
          strokeWidth={strokeWidth}
        />
        <circle
          cx="12"
          cy="12"
          r={RING_RADIUS}
          fill="none"
          stroke={SEVERITY_COLOR[contextSeverity(percent)]}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={RING_CIRCUMFERENCE * (1 - percent / 100)}
          className="transition-[stroke-dashoffset,stroke] duration-300 ease-out motion-reduce:transition-none"
        />
      </svg>
      {label === undefined ? null : (
        <span
          className="relative text-3xs leading-none font-medium tracking-tight tabular-nums"
          aria-hidden
        >
          {label}
        </span>
      )}
    </span>
  );
}

function StatTile({ label, value, cold }: { label: string; value: string; cold?: boolean }) {
  return (
    <div className={cn("min-w-0 rounded-lg bg-card px-2.5 py-2", cold && "bg-warning-surface")}>
      <div className="text-muted-foreground text-2xs">{label}</div>
      <div
        className={cn(
          "mt-0.5 text-xs font-medium tabular-nums [overflow-wrap:anywhere] text-balance",
          cold && "text-warning-foreground",
        )}
      >
        {value}
      </div>
    </div>
  );
}

function FoldRow({
  title,
  summary,
  warn,
  children,
}: {
  title: string;
  summary: string;
  warn?: boolean;
  children: ReactNode;
}) {
  return (
    <Collapsible>
      <CollapsibleTrigger className="group flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70">
        <ChevronRightIcon
          aria-hidden="true"
          className="size-3.5 shrink-0 text-muted-foreground transition-transform group-data-[panel-open]:rotate-90 motion-reduce:transition-none"
        />
        <span className="font-medium">{title}</span>
        <span
          className={cn(
            "ms-auto tabular-nums text-muted-foreground",
            warn && "text-warning-foreground",
          )}
        >
          {summary}
        </span>
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="ps-8 pe-2.5 pb-2.5">{children}</div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function ActionRow({
  icon,
  label,
  description,
  disabled,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  description: string;
  disabled?: boolean | undefined;
  onClick?: (() => void) | undefined;
}) {
  return (
    <button
      type="button"
      className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70 disabled:cursor-not-allowed disabled:hover:bg-transparent [&>svg]:mt-0.5 [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:text-muted-foreground disabled:[&>span:first-of-type]:opacity-60 disabled:[&>svg]:opacity-60"
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
      <span className="flex min-w-0 flex-col">
        <span className="text-xs font-medium">{label}</span>
        <span className="text-pretty font-normal text-muted-foreground text-xs leading-4">
          {description}
        </span>
      </span>
    </button>
  );
}

/**
 * The composer's one usage control, beside Send: a context ring with the tokens in context.
 * Hover or focus shows context, prompt cache and speed in one card.
 */
export function ContextWindowMeter(props: {
  usage: ContextWindowSnapshot | null;
  velocity?: VelocitySummary | null | undefined;
  modelDisplayName?: string | null;
  onCompact?: (() => void) | undefined;
  compactDisabled?: boolean | undefined;
  compactDisabledReason?: string | null | undefined;
  threadTarget?: ThreadTarget | null | undefined;
  onLightCopy?: (() => void) | undefined;
  lightCopyDisabled?: boolean | undefined;
  onHandoff?: (() => void) | undefined;
  handoffDisabled?: boolean | undefined;
}) {
  const { modelDisplayName, onCompact, compactDisabled, compactDisabledReason } = props;
  const { onLightCopy, lightCopyDisabled, onHandoff, handoffDisabled } = props;
  const [open, setOpen] = useState(false);
  // The copy opens another chat, so close the card instead of leaving it over that chat.
  const startLightCopy = onLightCopy
    ? () => {
        setOpen(false);
        onLightCopy();
      }
    : undefined;
  const startHandoff = onHandoff
    ? () => {
        setOpen(false);
        onHandoff();
      }
    : undefined;
  const { usage, velocity } = props;
  const cache = useCacheAwareness({
    usage,
    chatKey: props.threadTarget
      ? `${props.threadTarget.environmentId}:${props.threadTarget.threadId}`
      : undefined,
  });
  const cacheWarning = useCacheActionWarning();
  const compact = () =>
    cacheWarning.run(
      (usage?.cachedInputTokens ?? 0) > 0
        ? {
            category: "context",
            confirmed: true,
            message: "Shortening history resets part of the cache and the summary uses tokens.",
          }
        : null,
      () => onCompact?.(),
    );
  const usedPercentage = formatPercentage(usage?.usedPercentage ?? null);
  const normalizedPercentage = Math.max(0, Math.min(100, usage?.usedPercentage ?? 0));
  // Percent inside the ring when the window size is known, else the token count, else "--".
  const ringLabel =
    usage === null
      ? "--"
      : usage.maxTokens !== null
        ? `${usedPercentLabel(normalizedPercentage)}%`
        : formatContextWindowTokens(usage.usedTokens);
  const usageColor = SEVERITY_COLOR[contextSeverity(normalizedPercentage)];
  const totalProcessedTokens = usage?.totalProcessedTokens ?? null;
  const showTotalProcessed = totalProcessedTokens !== null && totalProcessedTokens > 0;
  const reuseEnded = cache.state === "possibly-expired";
  const suggestLightCopy =
    onLightCopy !== undefined &&
    shouldSuggestLightCopy({ usedTokens: usage?.usedTokens, reuseEnded });
  const verdict = { headline: contextHeadline(usage?.usedPercentage ?? null) };
  const verdictDetail =
    usage === null
      ? "They show after the first reply."
      : usage.maxTokens !== null
        ? `${formatContextWindowTokens(usage.usedTokens)} of ${formatContextWindowTokens(usage.maxTokens ?? null)} tokens in memory${
            usage.compactsAutomatically && normalizedPercentage >= 70
              ? `. ${formatContextWindowCompactionMessage(modelDisplayName, usage.autoCompactThreshold)}`
              : ""
          }`
        : `${formatContextWindowTokens(usage.usedTokens)} tokens in memory`;

  return (
    <>
      {cacheWarning.dialog}
      <PreviewCard open={open} onOpenChange={setOpen}>
        <PreviewCardTrigger
          delay={150}
          closeDelay={onCompact ? 150 : 0}
          render={
            <Button
              size="compact"
              variant="ghost-muted"
              className="shrink-0"
              aria-label={`Prompt cache: ${cacheStatusLabel(cache)}. ${
                usage === null
                  ? "Chat memory use not known yet"
                  : usage.maxTokens !== null && usedPercentage
                    ? `Chat memory ${usedPercentage} used`
                    : `Chat memory: ${formatContextWindowTokens(usage.usedTokens)} tokens used`
              }${velocity?.modelStreamTps != null || velocity?.averageTurnTps != null ? `, last reply ${formatTpsLabel(velocity.modelStreamTps ?? velocity.averageTurnTps)}` : ""}. Show usage details`}
            >
              <ContextRing
                usedPercentage={usage?.usedPercentage ?? null}
                className="size-7"
                label={ringLabel}
              />
            </Button>
          }
        />
        <PreviewCardPopup
          {...composerFloatingLayerProps}
          side="top"
          align="end"
          className="w-80 text-left whitespace-normal overflow-visible"
        >
          <div className="flex flex-col gap-1 p-1.5">
            <div className="flex items-center gap-3 px-2.5 pt-2.5 pb-1.5">
              <ContextRing
                usedPercentage={usage?.usedPercentage ?? null}
                className="size-11"
                label={ringLabel}
              />
              <div className="min-w-0">
                <div className="text-sm leading-5 font-semibold">{verdict.headline}</div>
                <div className="text-pretty text-muted-foreground text-xs leading-4 tabular-nums">
                  {verdictDetail}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1 p-1">
              <StatTile label="Reuse" value={cacheStatusLabel(cache)} cold={reuseEnded} />
              <StatTile
                label="Cost"
                value={usage?.cost != null ? formatContextWindowCost(usage.cost) : "--"}
              />
              <StatTile
                label="Speed"
                value={
                  velocity?.modelStreamTps != null || velocity?.averageTurnTps != null
                    ? formatTpsLabel(velocity.modelStreamTps ?? velocity.averageTurnTps)
                    : "--"
                }
              />
            </div>
            {suggestLightCopy ? (
              <div className="m-1 flex flex-col gap-2.5 rounded-lg border bg-card p-3">
                <div>
                  <div className="text-xs font-semibold">Make your next message lighter</div>
                  <p className="mt-0.5 text-pretty text-muted-foreground text-xs leading-4">
                    Reuse ended, so your next message rereads all{" "}
                    {formatContextWindowTokens(usage?.usedTokens ?? null)} and uses more of your
                    plan. A light copy rereads up to about 40K.
                  </p>
                </div>
                <Button
                  size="sm"
                  className="w-full justify-center"
                  disabled={lightCopyDisabled}
                  onClick={startLightCopy}
                >
                  <FeatherIcon aria-hidden="true" />
                  Continue in a light copy
                </Button>
              </div>
            ) : null}
            <div className="mt-0.5 border-t pt-0.5">
              {props.threadTarget ? (
                <FoldRow
                  title="What fills memory"
                  summary={formatContextWindowTokens(usage?.usedTokens ?? null)}
                >
                  <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-xs leading-4 tabular-nums">
                    <OverheadRows
                      threadTarget={props.threadTarget}
                      contextTokens={usage?.usedTokens ?? null}
                    />
                    {showTotalProcessed ? (
                      <>
                        <dt className="text-muted-foreground">Total processed</dt>
                        <dd className="text-right">
                          {formatContextWindowTokens(totalProcessedTokens)}
                        </dd>
                      </>
                    ) : null}
                  </dl>
                </FoldRow>
              ) : null}
              <FoldRow title="Reuse" summary={cacheStatusLabel(cache)} warn={reuseEnded}>
                <CacheSection
                  label={cacheStatusLabel(cache)}
                  ledger={velocity?.ledger ?? null}
                  cachedTokens={usage?.cachedInputTokens ?? null}
                  cacheBreak={velocity?.cacheBreak ?? null}
                />
              </FoldRow>
              {velocity ? (
                <FoldRow
                  title="Speed"
                  summary={formatTpsLabel(
                    velocity.modelStreamTps ?? velocity.averageTurnTps ?? null,
                  )}
                >
                  <SpeedSection summary={velocity} />
                </FoldRow>
              ) : null}
            </div>
            {onCompact || onHandoff || (onLightCopy && !suggestLightCopy) ? (
              <div className="mt-0.5 flex flex-col border-t pt-1">
                {onCompact ? (
                  <ActionRow
                    icon={<Minimize2Icon aria-hidden="true" />}
                    label="Shorten history"
                    description={
                      compactDisabled && compactDisabledReason
                        ? compactDisabledReason
                        : "Summarize older turns in this chat."
                    }
                    disabled={compactDisabled}
                    onClick={compact}
                  />
                ) : null}
                {onHandoff ? (
                  <ActionRow
                    icon={<LinkIcon aria-hidden="true" />}
                    label="Handoff"
                    description={
                      handoffDisabled
                        ? "Available after the reply finishes."
                        : "Continue in a fresh session that starts from a short brief."
                    }
                    disabled={handoffDisabled}
                    onClick={startHandoff}
                  />
                ) : null}
                {onLightCopy && !suggestLightCopy ? (
                  <ActionRow
                    icon={<FeatherIcon aria-hidden="true" />}
                    label="Continue in a light copy"
                    description={
                      lightCopyDisabled
                        ? "Available after a reply finishes."
                        : "Open a linked chat with a summary and your newest messages."
                    }
                    disabled={lightCopyDisabled}
                    onClick={startLightCopy}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </PreviewCardPopup>
      </PreviewCard>
    </>
  );
}
