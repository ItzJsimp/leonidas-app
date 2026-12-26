import { ChatGptUsageButton } from "../settings/ChatGptUsageButton";
import { usesChatGptSharing } from "@t3tools/shared/usageLimits";
import { RefreshIcon } from "~/components/ui/refresh-icon";
import { useAtomValue } from "@effect/atom-react";
import {
  ProviderDriverKind,
  USAGE_CONTRACT_VERSION,
  type EnvironmentId,
  type UsageProviderKind,
} from "@t3tools/contracts";
import { CircleAlertIcon, ChevronDownIcon, InfoIcon, SlidersHorizontalIcon } from "lucide-react";
import { Fragment, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import {
  DEFAULT_LIMITS_REFRESH_COOLDOWN_MS,
  cursorKeychainAccessEnvironments,
  refreshUsageLimits,
} from "@t3tools/client-runtime/state/usage";
import {
  updatingProvidersLabel,
  usageEnvironmentProgress,
  usageLoadingState,
} from "@t3tools/client-runtime/state/usage-progress";

import {
  isCompatibleUsageContractVersion,
  isModelCostUnknown,
  type DailyTotals,
  type HourlyTotals,
  type MergedUsage,
} from "@t3tools/shared/usageMerge";

import { cn } from "../../lib/utils";
import { usePrimarySettings } from "../../hooks/useSettings";
import { resolveHour12 } from "../../timestampFormat";
import { environmentPresentations } from "../../state/presentation";
import { primaryServerKeybindingsAtom, serverEnvironment } from "../../state/server";
import { isCommandPaletteOpen } from "../../commandPaletteBus";
import { isModelPickerOpen } from "../../modelPickerVisibility";
import { shortcutLabelForCommand } from "../../keybindings";
import { useUsage, type EnvironmentUsageStatus } from "../../state/usage";
import { useAtomCommand } from "../../state/use-atom-command";
import {
  enumerateDays,
  enumerateHourStarts,
  formatCount,
  formatDateTimeShort,
  formatDayShort,
  formatHourShort,
  formatPercent,
  formatTokens,
  formatUsageContractMismatch,
  formatUsd,
} from "@t3tools/shared/usageFormat";
import { Button, InlineButton } from "../ui/button";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import {
  Menu,
  MenuCheckboxItem,
  MenuItem,
  MenuPopup,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { ScrollArea } from "../ui/scroll-area";
import { AppRouteModal, AppRouteModalClose } from "../AppRouteModal";
import { Skeleton } from "../ui/skeleton";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { QuotaAudit } from "./QuotaAudit";
import { QUOTA_RANGES, quotaRangeFor } from "./quotaAudit.logic";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
  WorkspaceBreadcrumbText,
} from "../WorkspaceBreadcrumb";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { LayaChecksSection } from "./LayaChecks";
import { UsageLimitsSection } from "./UsageLimits";
import { UsagePriceOverrides } from "./UsagePriceOverrides";
import { UsageProviderChart } from "./UsageProviderChart";
import { SpeedPremium, UsageModelDialog } from "./UsageModelDialog";
import { UsageShareBar } from "./UsageShareBar";
import {
  API_COST_NOTE,
  CACHE_READ_NOTE,
  cacheHitRate,
  costTypeSegments,
  displayModelName,
  freeModelKind,
  freshTokens,
  usageHighlights,
  modelShare,
  accountBreakdownRows,
  providerBreakdownRows,
  sortModelsByTokens,
  speedCostSegments,
  tokenTypeSegments,
} from "./usageBreakdown";
import { METRIC_OPTIONS, resolveUsageShortcut, type UsageMetric } from "./usageShortcuts";
import {
  USAGE_RANGES,
  makeRangeWindow,
  rangeById,
  rangeIdForDays,
  type UsageRangeId,
} from "./usageRanges";
import { useVisibleInterval } from "../../hooks/useVisibleInterval";
import { PROVIDER_ORDER, PROVIDER_PRESENTATION, providersWithUsage } from "./usageProviders";
import {
  readUsagePagePreferences,
  saveUsagePagePreferences,
  type UsagePagePreferences,
} from "./usagePagePreferences";
import { Tip } from "~/components/twoState/Tip";

function isUsageMetric(value: string | null | undefined): value is UsageMetric {
  return METRIC_OPTIONS.some((option) => option.value === value);
}

function isUsageRangeId(value: string): value is UsageRangeId {
  return USAGE_RANGES.some((range) => range.id === value);
}

const providerLabel = (provider: UsageProviderKind) => PROVIDER_PRESENTATION[provider].label;

export function UsagePage() {
  const [preferences, setPreferences] = useState(readUsagePagePreferences);
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const hour12 = usePrimarySettings((settings) => resolveHour12(settings.timestampFormat));
  const shortcutTitle = (
    option: { readonly label: string } & {
      readonly command?:
        | (typeof METRIC_OPTIONS)[number]["command"]
        | "usage.period.day"
        | "usage.period.week"
        | "usage.period.month"
        | "usage.period.quarter";
    },
  ) => {
    if (option.command === undefined) return option.label;
    const shortcut = shortcutLabelForCommand(keybindings, option.command, {
      context: { usagePageOpen: true },
    });
    return shortcut ? `${option.label} (${shortcut})` : option.label;
  };
  const [windowSelection, setWindowSelection] = useState(() => {
    const rangeId = preferences.range ?? rangeIdForDays(preferences.windowDays);
    return { rangeId, window: makeRangeWindow(rangeId) };
  });
  const metric = preferences.metric;
  const showingLimits = metric === "limits";
  const showingQuota = metric === "quota";
  const [quotaRefresh, setQuotaRefresh] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [limitsNow, setLimitsNow] = useState(() => Date.now());
  const refreshingRef = useRef(false);
  const [breakdown, setBreakdown] = useState<"model" | "provider" | "account" | "time">("model");
  const [priceDialog, setPriceDialog] = useState<{ readonly model?: string } | null>(null);
  const [selectedModelKey, setSelectedModelKey] = useState<string | null>(null);
  const [selectedEnvironmentIds, setSelectedEnvironmentIds] =
    useState<ReadonlySet<EnvironmentId> | null>(null);
  const hiddenProviders = useMemo(
    () => new Set(preferences.hiddenProviders),
    [preferences.hiddenProviders],
  );
  const { rangeId, window } = windowSelection;
  const {
    merged: answeredUsage,
    environments,
    selectedEnvironments,
    shown,
    isPartial,
    refresh,
  } = useUsage(window, selectedEnvironmentIds, hiddenProviders);
  // Until a new window's first answer, the previous one stays on screen, muted.
  const merged = shown?.merged ?? answeredUsage;
  const shownWindow = shown?.window ?? window;
  const shownHourly = shownWindow.resolution === "hour";
  const shownBucketMinutes = shownWindow.bucketMinutes ?? 60;
  // Short windows are read minute by minute, so labels need the minute.
  const shownMinutes = shownHourly && shownBucketMinutes < 60;
  const refreshingUsage = isRefreshing && !showingLimits;
  // Usage kept from another window is all old, so every figure stays muted.
  const showingKept = shown !== null && shown.window !== window;
  const loading = useMemo(() => {
    if (showingKept) {
      return { partial: true, everyProvider: true, providers: new Set<UsageProviderKind>() };
    }
    const state = usageLoadingState(selectedEnvironments, refreshingUsage);
    // A hidden provider still refreshing must not add its row or mute the totals.
    const providers = new Set([...state.providers].filter((p) => !hiddenProviders.has(p)));
    return {
      partial: state.everyProvider || providers.size > 0,
      everyProvider: state.everyProvider,
      providers,
    };
  }, [showingKept, refreshingUsage, selectedEnvironments, hiddenProviders]);
  const isProviderLoading = (provider: UsageProviderKind) =>
    loading.everyProvider || loading.providers.has(provider);
  const presentations = useAtomValue(environmentPresentations.presentationsAtom);
  const providersByEnvironment = useAtomValue(environmentPresentations.providersByEnvironmentAtom);
  const cursorAccessEnvironments = hiddenProviders.has("cursor")
    ? []
    : cursorKeychainAccessEnvironments(selectedEnvironments);
  const sourceMessages = [
    ...new Set(
      selectedEnvironments.flatMap(
        (environment) =>
          environment.summary?.sources.flatMap((source) =>
            source.message &&
            !source.action &&
            !hiddenProviders.has(source.fingerprint.provider) &&
            (source.status === "partial" ||
              source.status === "failed" ||
              source.fingerprint.provider === "cursor")
              ? [source.message]
              : [],
          ) ?? [],
      ),
    ),
  ];
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });

  const canReadDiagnostics = selectedEnvironments.some(
    (environment) => environment.canReadDiagnostics,
  );

  const days = useMemo(
    () => enumerateDays(shownWindow.sinceDay, shownWindow.untilDay),
    [shownWindow.sinceDay, shownWindow.untilDay],
  );
  const hours = useMemo(
    () =>
      shownWindow.sinceTime === undefined || shownWindow.untilTime === undefined
        ? []
        : enumerateHourStarts(
            shownWindow.sinceTime,
            shownWindow.untilTime,
            shownWindow.bucketMinutes ?? 60,
          ),
    [shownWindow.sinceTime, shownWindow.untilTime, shownWindow.bucketMinutes],
  );
  // Newest first: the window can run 90 periods, so the interesting end
  // belongs at the top of the table.
  const breakdownPeriods = useMemo<readonly (DailyTotals | HourlyTotals)[]>(
    () => (shownHourly ? merged.hourly : merged.daily).toReversed(),
    [shownHourly, merged.daily, merged.hourly],
  );
  const breakdownModels = useMemo(
    () =>
      breakdown === "model" && metric === "tokens"
        ? sortModelsByTokens(merged.models)
        : merged.models,
    [breakdown, merged.models, metric],
  );
  const providersWithData = useMemo(() => providersWithUsage(merged.providers), [merged.providers]);
  const providerRows = useMemo(
    () => providerBreakdownRows(merged.providers.toSorted((a, b) => b.totalTokens - a.totalTokens)),
    [merged.providers],
  );
  // A provider still refreshing keeps its row and line before its usage lands.
  const accountRows = useMemo(() => accountBreakdownRows(merged.providers), [merged.providers]);
  const activeProviders = useMemo(
    () =>
      PROVIDER_ORDER.filter(
        (provider) => providersWithData.includes(provider) || loading.providers.has(provider),
      ),
    [loading.providers, providersWithData],
  );
  const chartLoadingProviders = useMemo(
    () =>
      new Set(
        activeProviders.filter(
          (provider) => loading.everyProvider || loading.providers.has(provider),
        ),
      ),
    [activeProviders, loading.everyProvider, loading.providers],
  );
  const selectedModel =
    selectedModelKey === null
      ? undefined
      : merged.models.find((model) => `${model.provider}:${model.model}` === selectedModelKey);
  const highlights = useMemo(
    () => usageHighlights(merged, { tokens: formatTokens, usd: formatUsd }, formatPercent),
    [merged],
  );
  const breakdownPeak = breakdownModels.reduce(
    (peak, model) => Math.max(peak, metric === "tokens" ? model.totalTokens : model.costUsd),
    0,
  );
  const summaryRows: Array<
    | { readonly kind: "usage"; readonly provider: UsageProviderKind }
    | { readonly kind: "enable"; readonly environment: EnvironmentUsageStatus }
  > = activeProviders.map((provider) => ({ kind: "usage", provider }));
  const cursorInsertAt =
    Math.max(activeProviders.indexOf("codex"), activeProviders.indexOf("claude")) + 1;
  summaryRows.splice(
    cursorInsertAt,
    0,
    ...cursorAccessEnvironments.map((environment) => ({ kind: "enable" as const, environment })),
  );
  const timeValueColumnWidth = `${60 / (activeProviders.length + 2)}%`;

  const updatePreferences = (patch: Partial<UsagePagePreferences>) => {
    const nextPreferences = { ...preferences, ...patch };
    setPreferences(nextPreferences);
    saveUsagePagePreferences(nextPreferences);
  };
  const selectWindow = (next: UsageRangeId) => {
    const nextRange = rangeById(next);
    updatePreferences({
      range: next,
      windowDays: "days" in nextRange ? nextRange.days : 1,
    });
    setWindowSelection({ rangeId: next, window: makeRangeWindow(next) });
  };
  const selectMetric = (nextMetric: UsageMetric) => {
    if (nextMetric === "limits") setLimitsNow(Date.now());
    // Readings last 30 days, so the quota view only offers 24h, 7d and 30d.
    if (nextMetric === "quota" && quotaRangeFor(rangeId).id !== rangeId) {
      selectWindow(quotaRangeFor(rangeId).id);
    }
    updatePreferences({ metric: nextMetric });
  };
  const refreshLimits = async (automatic = false, afterPending = false) => {
    try {
      await Promise.all(
        Array.from(presentations, ([environmentId, presentation]) => {
          if (selectedEnvironmentIds !== null && !selectedEnvironmentIds.has(environmentId)) return;
          if (presentation.connection.phase === "connected" && presentation.serverConfig !== null) {
            return refreshUsageLimits(
              environmentId,
              () => refreshProviders({ environmentId, input: {} }),
              automatic,
              afterPending,
            );
          }
        }),
      );
    } finally {
      setLimitsNow(Date.now());
    }
  };
  const onUsageKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      isCommandPaletteOpen() ||
      isModelPickerOpen()
    )
      return;

    const command = resolveUsageShortcut(event, keybindings);
    const metricOption = METRIC_OPTIONS.find((option) => option.command === command);
    const periodOption = USAGE_RANGES.find(
      (option) => "command" in option && option.command === command,
    );
    if (!metricOption && !periodOption) return;

    event.preventDefault();
    event.stopPropagation();
    if (metricOption) selectMetric(metricOption.value);
    if (
      periodOption &&
      !showingLimits &&
      (!showingQuota || QUOTA_RANGES.some((range) => range.id === periodOption.id))
    ) {
      selectWindow(periodOption.id);
    }
  });

  useEffect(() => {
    globalThis.window.addEventListener("keydown", onUsageKeyDown, true);
    return () => globalThis.window.removeEventListener("keydown", onUsageKeyDown, true);
  }, []);

  const refreshWindow = () => {
    if (refreshingRef.current) return;
    if (showingQuota) {
      setQuotaRefresh((count) => count + 1);
      return;
    }

    if (showingLimits) {
      refreshingRef.current = true;
      setIsRefreshing(true);
      void refreshLimits().finally(() => {
        refreshingRef.current = false;
        setIsRefreshing(false);
      });
      return;
    }
    const nextWindow = makeRangeWindow(rangeId);
    if (
      nextWindow.sinceDay !== window.sinceDay ||
      nextWindow.untilDay !== window.untilDay ||
      nextWindow.sinceTime !== window.sinceTime ||
      nextWindow.untilTime !== window.untilTime
    ) {
      setWindowSelection({ rangeId, window: nextWindow });
    }
    refreshingRef.current = true;
    setIsRefreshing(true);
    void refresh(nextWindow).finally(() => {
      refreshingRef.current = false;
      setIsRefreshing(false);
    });
  };
  const connectedLimitsEnvironments = [...presentations]
    .filter(
      ([environmentId, presentation]) =>
        presentation.connection.phase === "connected" &&
        presentation.serverConfig !== null &&
        (selectedEnvironmentIds === null || selectedEnvironmentIds.has(environmentId)),
    )
    .map(([environmentId]) => environmentId)
    .sort()
    .join(",");
  const autoRefreshLimits = useEffectEvent(() => {
    void refreshLimits(true);
  });
  useEffect(() => {
    if (!showingLimits || !connectedLimitsEnvironments) return;
    autoRefreshLimits();
  }, [showingLimits, connectedLimitsEnvironments]);
  // Claude's quota probe is cached for five minutes. In-turn rate-limit events update these rows
  // live, so this poll only catches other devices, and a hidden window has no one to show it to.
  useVisibleInterval(
    autoRefreshLimits,
    DEFAULT_LIMITS_REFRESH_COOLDOWN_MS + 5_000,
    showingLimits && Boolean(connectedLimitsEnvironments),
  );

  // Names the period on screen, which is the previous one until the new one answers.
  const windowLabel =
    shownHourly && shownWindow.sinceTime !== undefined && shownWindow.untilTime !== undefined
      ? `${formatDateTimeShort(shownWindow.sinceTime, shownWindow.timeZone, hour12, shownMinutes)} to ${formatDateTimeShort(shownWindow.untilTime, shownWindow.timeZone, hour12, shownMinutes)}`
      : `${formatDayShort(shownWindow.sinceDay)} to ${formatDayShort(shownWindow.untilDay)}`;
  const topbarContent = (
    <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 py-2 xl:flex">
      <WorkspaceBreadcrumb ariaLabel="Usage breadcrumb" className="min-w-0">
        <WorkspaceBreadcrumbItem>
          <h1>Usage</h1>
        </WorkspaceBreadcrumbItem>
        <WorkspaceBreadcrumbSeparator />
        <WorkspaceBreadcrumbItem className="min-w-10 shrink">
          <UsageEnvironmentFilter
            environments={environments}
            selectedEnvironments={selectedEnvironments}
            selectedEnvironmentIds={selectedEnvironmentIds}
            onSelectionChange={setSelectedEnvironmentIds}
            showUsageStatus={!showingLimits && !showingQuota}
            refreshing={refreshingUsage}
            isPartial={isPartial}
            duplicateSources={merged.duplicateSources}
            contractMismatches={merged.contractMismatches}
            onOpenModelPrices={() => setPriceDialog({})}
          />
        </WorkspaceBreadcrumbItem>
        <WorkspaceBreadcrumbSeparator />
        <WorkspaceBreadcrumbItem current className="min-w-10">
          <UsageProviderFilter
            hiddenProviders={hiddenProviders}
            onChange={(next) => updatePreferences({ hiddenProviders: next })}
          />
        </WorkspaceBreadcrumbItem>
      </WorkspaceBreadcrumb>
      <Tip
        text={showingLimits ? "Refresh limits" : showingQuota ? "Refresh quota" : "Refresh usage"}
      >
        <Button
          className="ms-auto"
          onClick={refreshWindow}
          aria-label={
            showingLimits ? "Refresh limits" : showingQuota ? "Refresh quota" : "Refresh usage"
          }
          aria-busy={isRefreshing}
          disabled={isRefreshing || (!showingLimits && !showingQuota && !canReadDiagnostics)}
          size="icon-sm"
          variant="ghost"
        >
          <RefreshIcon size="sm" refreshing={isRefreshing} />
        </Button>
      </Tip>
    </div>
  );

  // Always on screen and wrapping, never collapsed into menus: the metric tabs
  // and the range presets are how the whole page is driven.
  const toolbar = (
    <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-x-3 gap-y-2 bg-background/95 px-1 py-2 backdrop-blur">
      <ToggleGroup
        aria-label="What to show"
        variant="segmented"
        value={[metric]}
        onValueChange={(next) => {
          const value = next[0];
          if (isUsageMetric(value)) selectMetric(value);
        }}
      >
        {METRIC_OPTIONS.map((option) => (
          <Toggle key={option.value} value={option.value} title={shortcutTitle(option)}>
            {option.label}
          </Toggle>
        ))}
      </ToggleGroup>
      {/* Limits has no period, so the presets stay in place but disabled;
          unmounting them would shift the metric tabs. */}
      {/* Focusable so a keyboard can scroll it while its presets are disabled. */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Time periods"
        className="min-w-0 max-w-full overflow-x-auto rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
      >
        <ToggleGroup
          aria-label="Time period"
          variant="segmented"
          value={[showingQuota ? quotaRangeFor(rangeId).id : rangeId]}
          disabled={showingLimits}
          onValueChange={(next) => {
            const value = next[0];
            if (value && isUsageRangeId(value)) selectWindow(value);
          }}
        >
          {USAGE_RANGES.map((option) => (
            <Toggle
              key={option.id}
              value={option.id}
              disabled={showingQuota && !QUOTA_RANGES.some((range) => range.id === option.id)}
              title={shortcutTitle({
                label: option.long,
                ...("command" in option ? { command: option.command } : {}),
              })}
            >
              {option.label}
            </Toggle>
          ))}
        </ToggleGroup>
      </div>
      {!showingLimits && !showingQuota ? (
        <span className="min-w-0 truncate text-xs text-muted-foreground">{windowLabel}</span>
      ) : null}
    </div>
  );

  return (
    <AppRouteModal label="Usage">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="@container/usage-header flex min-h-12 shrink-0 items-center gap-1 border-b ps-5 pe-2">
          {topbarContent}
          <AppRouteModalClose />
        </header>

        <ScrollArea className="min-h-0 flex-1">
          <WorkspacePageContainer width="wide">
            {toolbar}
            {selectedEnvironments.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {environments.length === 0
                  ? `Connect to a computer to see ${showingLimits ? "limits" : showingQuota ? "quota" : "usage"}.`
                  : `Select a computer to see ${showingLimits ? "limits" : showingQuota ? "quota" : "usage"}.`}
              </p>
            ) : showingQuota ? (
              <QuotaAudit
                environments={selectedEnvironments.map((environment) => ({
                  environmentId: environment.environmentId,
                  label: environment.label,
                }))}
                days={quotaRangeFor(rangeId).days}
                refreshSignal={quotaRefresh}
              />
            ) : showingLimits ? (
              <div className="flex flex-col gap-8">
                <UsageLimitsSection
                  selectedEnvironmentIds={selectedEnvironmentIds}
                  hiddenProviders={hiddenProviders}
                  now={limitsNow}
                  cursorPrompt={
                    cursorAccessEnvironments.length > 0 ? (
                      <CursorEnableLimits
                        environments={cursorAccessEnvironments}
                        onEnabled={() => {
                          void refresh();
                          void refreshLimits(false, true);
                        }}
                      />
                    ) : null
                  }
                />
                <LayaChecksSection refreshedAt={limitsNow} />
              </div>
            ) : shown === null ? (
              <UsageSkeleton />
            ) : !canReadDiagnostics ? (
              <div className="space-y-2 py-12 text-center text-sm text-muted-foreground">
                {selectedEnvironments.map((environment) => (
                  <p key={environment.environmentId}>
                    {selectedEnvironments.length > 1 ? `${environment.label}: ` : null}
                    {environment.error}
                  </p>
                ))}
              </div>
            ) : (
              <div aria-busy={loading.partial} className="flex flex-col gap-6">
                {sourceMessages.map((message) => (
                  <p key={message} className="mb-4 text-sm text-muted-foreground">
                    {message}
                  </p>
                ))}
                <section className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
                  <div className="flex min-w-0 flex-col gap-5">
                    <div className="flex flex-col gap-1">
                      <span
                        className={cn(
                          "text-4xl font-semibold text-foreground tabular-nums",
                          figureClass(loading.partial),
                        )}
                      >
                        {metric === "cost"
                          ? formatUsd(merged.costUsd)
                          : formatTokens(merged.totalTokens)}
                      </span>
                      <span
                        className="text-xs text-foreground"
                        title={metric === "cost" ? API_COST_NOTE : CACHE_READ_NOTE}
                      >
                        {metric === "cost"
                          ? "Cost at public prices"
                          : "Text processed (includes reused text)"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <span className={figureClass(loading.partial)}>
                          {formatCount(merged.sessions)} chats
                          {metric === "tokens" && merged.totalTokens > 0
                            ? ` · ${formatTokens(freshTokens(merged))} new`
                            : null}
                        </span>
                        {metric === "cost" && merged.costQuality.unpricedShare > 0 && (
                          <Popover>
                            <PopoverTrigger
                              openOnHover
                              render={<InlineButton tone="muted" />}
                              aria-label="Details about usage without a price"
                            >
                              <InfoIcon className="size-3" aria-hidden />
                            </PopoverTrigger>
                            <PopoverPopup side="top" tooltipStyle>
                              This estimate leaves out{" "}
                              {formatPercent(merged.costQuality.unpricedShare)} of the usage,
                              because it has no price.
                            </PopoverPopup>
                          </Popover>
                        )}
                      </span>
                    </div>

                    {!hiddenProviders.has("codex") &&
                    [...providersByEnvironment].some(
                      ([id, providers]) =>
                        (selectedEnvironmentIds === null || selectedEnvironmentIds.has(id)) &&
                        providers.some(usesChatGptSharing),
                    ) ? (
                      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>ChatGPT shared usage</span>
                        <ChatGptUsageButton size="xs" />
                      </div>
                    ) : null}

                    {summaryRows.map((row) => {
                      if (row.kind === "enable") {
                        return (
                          <CursorEnableRow
                            key={`enable:${row.environment.environmentId}`}
                            environmentId={row.environment.environmentId}
                            label={row.environment.label}
                            showEnvironment={selectedEnvironments.length > 1}
                            onEnabled={() => {
                              void refresh();
                              void refreshLimits(false, true);
                            }}
                          />
                        );
                      }
                      const provider = row.provider;
                      const totals = merged.providers.find((entry) => entry.provider === provider);
                      const share =
                        metric === "cost" ? (totals?.costShare ?? 0) : (totals?.tokenShare ?? 0);
                      const providerSessions = totals?.sessions ?? 0;
                      const sessionLabel = `${formatCount(providerSessions)} ${
                        providerSessions === 1 ? "session" : "sessions"
                      }`;
                      const providerLoading = isProviderLoading(provider);
                      const awaitingData = providerLoading && !providersWithData.includes(provider);
                      return (
                        <div key={provider} className="flex flex-col gap-1">
                          <div className="flex items-baseline justify-between gap-4">
                            <span className="flex min-w-0 items-center gap-2 text-sm text-foreground">
                              <span
                                aria-hidden
                                className="size-2 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: PROVIDER_PRESENTATION[provider].color,
                                }}
                              />
                              <ProviderMark provider={provider} className="size-4" />
                              <span className="flex min-w-0 items-baseline gap-1.5">
                                <span className="truncate">
                                  {PROVIDER_PRESENTATION[provider].label}
                                </span>
                                <span
                                  className={cn(
                                    "shrink-0 whitespace-nowrap text-2xs text-muted-foreground tabular-nums",
                                    figureClass(providerLoading),
                                    awaitingData && "invisible",
                                  )}
                                >
                                  {sessionLabel}
                                </span>
                              </span>
                            </span>
                            <span
                              className={cn(
                                "shrink-0 text-sm font-medium text-foreground tabular-nums",
                                figureClass(providerLoading),
                              )}
                            >
                              {awaitingData
                                ? "-"
                                : metric === "cost"
                                  ? formatUsd(totals?.costUsd ?? 0)
                                  : formatTokens(totals?.totalTokens ?? 0)}
                            </span>
                          </div>
                          {/* Kept while awaiting data so the row does not grow when it lands. */}
                          <span
                            className={cn(
                              "text-xs text-muted-foreground",
                              figureClass(providerLoading),
                              awaitingData && "invisible",
                            )}
                          >
                            {metric === "cost"
                              ? `${formatPercent(share)} of cost · ${formatTokens(totals?.totalTokens ?? 0)} tokens`
                              : `${formatPercent(share)} of tokens · ${formatUsd(totals?.costUsd ?? 0)}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex min-w-0 flex-col gap-3">
                    <h2 className="text-sm font-medium text-foreground">
                      {shownHourly ? (shownMinutes ? "Per-minute" : "Hourly") : "Daily"}{" "}
                      {metric === "tokens" ? "processed tokens" : "API-equivalent cost"}
                    </h2>
                    <UsageProviderChart
                      providers={activeProviders}
                      loadingProviders={chartLoadingProviders}
                      days={days}
                      daily={merged.daily}
                      hours={hours}
                      hourly={merged.hourly}
                      withMinutes={shownMinutes}
                      metric={metric}
                      referenceTime={shownWindow.untilTime}
                      resolution={shownHourly ? "hour" : "day"}
                      timeZone={shownWindow.timeZone}
                    />
                  </div>
                </section>

                <section className="flex flex-col gap-2">
                  <h2 className="text-sm font-medium text-foreground">Totals</h2>
                  <div className="grid grid-cols-2 gap-x-6 gap-y-4 py-1 md:grid-cols-4">
                    <Metric
                      loading={loading.partial}
                      label="Text processed (includes reused text)"
                      title={CACHE_READ_NOTE}
                      value={formatTokens(merged.totalTokens)}
                    />
                    <Metric
                      loading={loading.partial}
                      label="New text"
                      title="New text sent + text saved for reuse + text the AI wrote. This shows real work and your limit better than all text processed. These are tokens."
                      value={formatTokens(freshTokens(merged))}
                    />
                    <Metric
                      loading={loading.partial}
                      label="Reused text sent"
                      value={formatTokens(merged.cachedInputTokens)}
                    />
                    <Metric
                      loading={loading.partial}
                      label="New text sent"
                      value={formatTokens(merged.uncachedInputTokens)}
                    />
                    <Metric
                      loading={loading.partial}
                      label="Text the AI wrote"
                      value={formatTokens(merged.outputTokens)}
                    />
                    <Metric
                      loading={loading.partial}
                      label="Thinking"
                      title="Text the AI used to think. It is already counted in the text the AI wrote."
                      value={formatTokens(merged.reasoningTokens)}
                    />
                    <Metric
                      loading={loading.partial}
                      label="Money saved by reusing text (public prices)"
                      title={API_COST_NOTE}
                      value={formatUsd(merged.costQuality.cacheSavingsUsd)}
                    />
                  </div>
                </section>

                {highlights.length > 0 ? (
                  <section className="flex flex-col gap-2">
                    <h2 className="text-sm font-medium text-foreground">Highlights</h2>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-4 py-1 md:grid-cols-4">
                      {highlights.map((item) => (
                        <div key={item.label} className="flex min-w-0 flex-col gap-0.5">
                          <span className="text-xs text-muted-foreground">{item.label}</span>
                          <span
                            className={cn(
                              "truncate text-sm font-medium text-foreground tabular-nums",
                              figureClass(loading.partial),
                            )}
                          >
                            {item.value}
                          </span>
                          {item.detail ? (
                            <span className="truncate text-xs text-muted-foreground">
                              {item.detail}
                            </span>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}

                {merged.totalTokens > 0 ? (
                  <section
                    className={cn(
                      "grid gap-x-12 gap-y-8 lg:grid-cols-2",
                      figureClass(loading.partial),
                    )}
                  >
                    {metric === "tokens" ? (
                      <UsageShareBar
                        label="Text by type"
                        segments={tokenTypeSegments(merged)}
                        format={formatTokens}
                      />
                    ) : (
                      <>
                        <UsageShareBar
                          label="Cost by type"
                          segments={costTypeSegments(merged.categoryCost)}
                          format={formatUsd}
                        />
                        {merged.speedCost.fast + merged.speedCost.ultrafast > 0 ? (
                          <UsageShareBar
                            label="Cost by speed"
                            segments={speedCostSegments(merged.speedCost)}
                            format={formatUsd}
                            aside={<SpeedPremium premiumUsd={merged.speedCost.premium} />}
                          />
                        ) : null}
                      </>
                    )}
                  </section>
                ) : null}

                <section className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-sm font-medium text-foreground">Breakdown</h2>
                    <ToggleGroup
                      aria-label="Usage breakdown"
                      variant="segmented"
                      value={[breakdown]}
                      onValueChange={(next) => {
                        const value = next[0];
                        if (
                          value === "model" ||
                          value === "provider" ||
                          value === "account" ||
                          value === "time"
                        )
                          setBreakdown(value);
                      }}
                    >
                      {(
                        [
                          { value: "model", label: "Model" },
                          { value: "provider", label: "AI service" },
                          { value: "account", label: "AI account" },
                          {
                            value: "time",
                            label: shownHourly ? (shownMinutes ? "Time" : "Hour") : "Day",
                          },
                        ] as const
                      ).map((option) => (
                        <Toggle key={option.value} value={option.value}>
                          {option.label}
                        </Toggle>
                      ))}
                    </ToggleGroup>
                  </div>

                  {breakdown === "model" ? (
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-right text-xs text-muted-foreground">
                          <th className="py-2 pr-3 text-left font-normal">#</th>
                          <th className="w-full py-2 text-left font-normal">Model</th>
                          <th className="py-2 pl-6 font-normal" title={API_COST_NOTE}>
                            Cost
                          </th>
                          <th className="hidden py-2 pl-6 font-normal sm:table-cell">Share</th>
                          <th
                            className="hidden py-2 pl-6 font-normal md:table-cell"
                            title="How much of the text the AI reused from its cache."
                          >
                            Reused
                          </th>
                          <th className="hidden py-2 pl-6 font-normal md:table-cell">Thinking</th>
                          <th
                            className="py-2 pl-6 font-normal"
                            title="Tokens: the units of text the AI reads and writes."
                          >
                            Text used
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {breakdownModels.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-6 text-center text-muted-foreground">
                              No activity in this time period. Pick a longer period.
                            </td>
                          </tr>
                        ) : (
                          breakdownModels.map((model, index) => {
                            const key = `${model.provider}:${model.model}`;
                            const value = metric === "tokens" ? model.totalTokens : model.costUsd;
                            const share = modelShare(
                              model,
                              metric === "tokens" ? "tokens" : "cost",
                            );
                            const rowFigures = figureClass(isProviderLoading(model.provider));
                            const cacheHit = cacheHitRate(model);
                            return (
                              <tr
                                key={key}
                                className="relative border-b border-border/50 text-right whitespace-nowrap text-muted-foreground tabular-nums transition-colors hover:bg-muted/50 has-focus-visible:bg-muted/50"
                              >
                                <td className="py-2.5 pr-3 text-left text-xs">{index + 1}</td>
                                <td className="py-2.5 text-left whitespace-normal">
                                  {/* The button's overlay makes the whole row open the model.
                                      Focus shows as the row's hover fill, not a ring. */}
                                  <button
                                    type="button"
                                    onClick={() => setSelectedModelKey(key)}
                                    className="flex items-center gap-2 text-left text-foreground outline-none after:absolute after:inset-0"
                                  >
                                    <ProviderMark provider={model.provider} className="size-3.5" />
                                    {displayModelName(model.model)}
                                    {model.efforts.length > 0 ? (
                                      <span
                                        className="rounded-sm border border-border px-1 text-3xs leading-4 font-medium text-muted-foreground"
                                        title={model.efforts
                                          .map(
                                            (entry) =>
                                              `${entry.effort}: ${formatTokens(entry.totalTokens)}`,
                                          )
                                          .join(", ")}
                                      >
                                        {model.efforts[0]?.effort}
                                        {model.efforts.length > 1
                                          ? ` +${model.efforts.length - 1}`
                                          : ""}
                                      </span>
                                    ) : null}
                                  </button>
                                  <div
                                    aria-hidden
                                    className={cn("mt-1.5 h-0.5 max-w-48", rowFigures)}
                                  >
                                    <div
                                      className="h-full rounded-full"
                                      style={{
                                        // A short minimum keeps tiny shares a dash, not a dot.
                                        width:
                                          value > 0 && breakdownPeak > 0
                                            ? `max(0.5rem, ${(value / breakdownPeak) * 100}%)`
                                            : 0,
                                        backgroundColor:
                                          PROVIDER_PRESENTATION[model.provider].color,
                                      }}
                                    />
                                  </div>
                                </td>
                                <td className={cn("py-2.5 pl-6 text-foreground", rowFigures)}>
                                  {freeModelKind(model.model) !== null ? (
                                    <span title="No cost: this model is free or runs on this computer">
                                      $0 ·{" "}
                                      <span className="text-muted-foreground">
                                        {freeModelKind(model.model) === "local"
                                          ? "Free · local"
                                          : "Free"}
                                      </span>
                                    </span>
                                  ) : isModelCostUnknown(model) ? (
                                    <span className="text-muted-foreground">No price</span>
                                  ) : (
                                    formatUsd(model.costUsd)
                                  )}
                                </td>
                                <td className={cn("hidden py-2.5 pl-6 sm:table-cell", rowFigures)}>
                                  {share === null ? "" : formatPercent(share)}
                                </td>
                                <td className={cn("hidden py-2.5 pl-6 md:table-cell", rowFigures)}>
                                  {cacheHit === null ? "-" : formatPercent(cacheHit)}
                                </td>
                                <td className={cn("hidden py-2.5 pl-6 md:table-cell", rowFigures)}>
                                  {model.tokens.reasoningTokens > 0
                                    ? formatTokens(model.tokens.reasoningTokens)
                                    : "-"}
                                </td>
                                <td className={cn("py-2.5 pl-6", rowFigures)}>
                                  {formatTokens(model.totalTokens)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  ) : breakdown === "provider" ? (
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-right text-xs text-muted-foreground">
                          <th className="w-full py-2 text-left font-normal">AI service</th>
                          <th className="py-2 pl-6 font-normal" title={API_COST_NOTE}>
                            Cost
                          </th>
                          <th className="hidden py-2 pl-6 font-normal sm:table-cell">Share</th>
                          <th className="py-2 pl-6 font-normal">Chats</th>
                          <th
                            className="py-2 pl-6 font-normal"
                            title="Tokens: the units of text the AI reads and writes."
                          >
                            Text used
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {merged.providers.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-muted-foreground">
                              No activity in this time period. Pick a longer period.
                            </td>
                          </tr>
                        ) : (
                          providerRows.map(({ totals: entry, sources }) => {
                            const rowFigures = figureClass(isProviderLoading(entry.provider));
                            return (
                              <Fragment key={entry.provider}>
                                <tr className="border-b border-border/50 text-right whitespace-nowrap text-muted-foreground tabular-nums">
                                  <td className="py-2.5 text-left text-foreground">
                                    <span className="flex items-center gap-2">
                                      <ProviderMark
                                        provider={entry.provider}
                                        className="size-3.5"
                                      />
                                      {providerLabel(entry.provider)}
                                    </span>
                                  </td>
                                  <td className={cn("py-2.5 pl-6 text-foreground", rowFigures)}>
                                    {formatUsd(entry.costUsd)}
                                  </td>
                                  <td
                                    className={cn("hidden py-2.5 pl-6 sm:table-cell", rowFigures)}
                                  >
                                    {formatPercent(
                                      metric === "tokens" ? entry.tokenShare : entry.costShare,
                                    )}
                                  </td>
                                  <td className={cn("py-2.5 pl-6", rowFigures)}>
                                    {formatCount(entry.sessions)}
                                  </td>
                                  <td className={cn("py-2.5 pl-6", rowFigures)}>
                                    {formatTokens(entry.totalTokens)}
                                  </td>
                                </tr>
                                {sources.map(({ label, totals: source }) => {
                                  const sourceTotal =
                                    metric === "tokens" ? merged.totalTokens : merged.costUsd;
                                  const sourceValue =
                                    metric === "tokens" ? source.totalTokens : source.costUsd;
                                  return (
                                    <tr
                                      key={`${entry.provider}:${source.sourcePath ?? ""}`}
                                      className="border-b border-border/50 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums"
                                    >
                                      <td className="py-2 pl-6 text-left" title={source.sourcePath}>
                                        {label}
                                      </td>
                                      <td className={cn("py-2 pl-6", rowFigures)}>
                                        {formatUsd(source.costUsd)}
                                      </td>
                                      <td
                                        className={cn("hidden py-2 pl-6 sm:table-cell", rowFigures)}
                                      >
                                        {formatPercent(
                                          sourceTotal === 0 ? 0 : sourceValue / sourceTotal,
                                        )}
                                      </td>
                                      <td className={cn("py-2 pl-6", rowFigures)}>
                                        {formatCount(source.sessions)}
                                      </td>
                                      <td className={cn("py-2 pl-6", rowFigures)}>
                                        {formatTokens(source.totalTokens)}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </Fragment>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  ) : breakdown === "account" ? (
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border text-right text-xs text-muted-foreground">
                          <th className="w-full py-2 text-left font-normal">AI account</th>
                          <th className="py-2 pl-6 font-normal" title={API_COST_NOTE}>
                            Cost
                          </th>
                          <th className="hidden py-2 pl-6 font-normal sm:table-cell">Share</th>
                          <th className="py-2 pl-6 font-normal">Chats</th>
                          <th
                            className="py-2 pl-6 font-normal"
                            title="Tokens: the units of text the AI reads and writes."
                          >
                            Text used
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {accountRows.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-6 text-center text-muted-foreground">
                              No activity in this time period. Pick a longer period.
                            </td>
                          </tr>
                        ) : (
                          accountRows.map((row) => {
                            const rowFigures = figureClass(isProviderLoading(row.provider));
                            const total = metric === "tokens" ? merged.totalTokens : merged.costUsd;
                            const value =
                              metric === "tokens" ? row.totals.totalTokens : row.totals.costUsd;
                            return (
                              <tr
                                key={`${row.provider}:${row.sourcePath ?? ""}`}
                                className="border-b border-border/50 text-right whitespace-nowrap text-muted-foreground tabular-nums"
                              >
                                <td
                                  className="py-2.5 text-left text-foreground"
                                  title={row.sourcePath}
                                >
                                  <span className="flex items-center gap-2">
                                    <ProviderMark provider={row.provider} className="size-3.5" />
                                    {providerLabel(row.provider)}
                                    <span className="text-muted-foreground">{row.label}</span>
                                  </span>
                                </td>
                                <td className={cn("py-2.5 pl-6 text-foreground", rowFigures)}>
                                  {formatUsd(row.totals.costUsd)}
                                </td>
                                <td className={cn("hidden py-2.5 pl-6 sm:table-cell", rowFigures)}>
                                  {formatPercent(total === 0 ? 0 : value / total)}
                                </td>
                                <td className={cn("py-2.5 pl-6", rowFigures)}>
                                  {formatCount(row.totals.sessions)}
                                </td>
                                <td className={cn("py-2.5 pl-6", rowFigures)}>
                                  {formatTokens(row.totals.totalTokens)}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full table-fixed text-sm">
                      <colgroup>
                        <col className="w-2/5" />
                        {activeProviders.map((provider) => (
                          <col key={provider} style={{ width: timeValueColumnWidth }} />
                        ))}
                        <col style={{ width: timeValueColumnWidth }} />
                        <col style={{ width: timeValueColumnWidth }} />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-border text-left text-xs text-muted-foreground">
                          <th className="py-2 font-normal">
                            {shownHourly ? (shownMinutes ? "Time" : "Hour") : "Day"}
                          </th>
                          {activeProviders.map((provider) => (
                            <th key={provider} className="py-2 text-right font-normal">
                              {PROVIDER_PRESENTATION[provider].label}
                            </th>
                          ))}
                          <th className="py-2 text-right font-normal">Total</th>
                          <th
                            className="py-2 text-right font-normal"
                            title="Tokens: the units of text the AI reads and writes."
                          >
                            Text used
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {breakdownPeriods.length === 0 ? (
                          <tr>
                            <td
                              colSpan={activeProviders.length + 3}
                              className="py-6 text-center text-muted-foreground"
                            >
                              No activity in this time period. Pick a longer period.
                            </td>
                          </tr>
                        ) : (
                          breakdownPeriods.map((period) => (
                            <tr
                              key={"hourStart" in period ? period.hourStart : period.day}
                              className="border-b border-border/50 transition-colors hover:bg-muted/50"
                            >
                              <td className="py-2 text-foreground">
                                {"hourStart" in period
                                  ? formatHourShort(
                                      period.hourStart,
                                      shownWindow.timeZone,
                                      hour12,
                                      shownMinutes,
                                    )
                                  : formatDayShort(period.day)}
                              </td>
                              {activeProviders.map((provider) => (
                                <td
                                  key={provider}
                                  className={cn(
                                    "py-2 text-right text-muted-foreground tabular-nums",
                                    figureClass(isProviderLoading(provider)),
                                  )}
                                >
                                  {formatUsd(period.byProvider.get(provider)?.costUsd ?? 0)}
                                </td>
                              ))}
                              <td
                                className={cn(
                                  "py-2 text-right text-foreground tabular-nums",
                                  figureClass(loading.partial),
                                )}
                              >
                                {formatUsd(period.costUsd)}
                              </td>
                              <td
                                className={cn(
                                  "py-2 text-right text-muted-foreground tabular-nums",
                                  figureClass(loading.partial),
                                )}
                              >
                                {formatTokens(period.totalTokens)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}
                </section>
              </div>
            )}
          </WorkspacePageContainer>
        </ScrollArea>
      </div>
      {selectedModel !== undefined && !showingLimits && !showingQuota ? (
        <UsageModelDialog
          model={selectedModel}
          environments={selectedEnvironments}
          metric={metric === "tokens" ? "tokens" : "cost"}
          chartWindow={{
            days,
            hours,
            withMinutes: shownMinutes,
            resolution: shownHourly ? "hour" : "day",
            timeZone: shownWindow.timeZone,
            referenceTime: shownWindow.untilTime,
          }}
          onSetPrice={() => {
            setSelectedModelKey(null);
            setPriceDialog({ model: selectedModel.model });
          }}
          onClose={() => setSelectedModelKey(null)}
        />
      ) : null}
      {priceDialog ? (
        <UsagePriceOverrides
          usage={environments}
          initialSelectedEnvironmentIds={selectedEnvironmentIds}
          initialModel={priceDialog.model}
          onOpenChange={(open) => {
            if (!open) setPriceDialog(null);
          }}
        />
      ) : null}
    </AppRouteModal>
  );
}

const CURSOR_KEYCHAIN_COPY = "Needs access to your Cursor sign-in in the macOS Keychain.";

function CursorEnableButton({
  environmentId,
  label,
  onEnabled,
  tooltip,
  buttonText = "Turn on",
}: {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly onEnabled: () => void;
  readonly tooltip: boolean;
  readonly buttonText?: string;
}) {
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    label: "enable Cursor account usage",
  });
  const [pending, setPending] = useState(false);
  const enable = async () => {
    setPending(true);
    try {
      const result = await updateSettings({
        environmentId,
        input: { patch: { cursorKeychainUsageEnabled: true } },
      });
      if (result._tag === "Success") onEnabled();
    } finally {
      setPending(false);
    }
  };
  const button = tooltip ? (
    <InlineButton
      disabled={pending}
      aria-busy={pending}
      aria-label={`Turn on Cursor usage from ${label}`}
      onClick={() => void enable()}
    >
      {buttonText}
    </InlineButton>
  ) : (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      aria-busy={pending}
      aria-label={`Turn on Cursor usage from ${label}`}
      onClick={() => void enable()}
    >
      {buttonText}
    </Button>
  );
  if (!tooltip) return button;
  return (
    <Tooltip>
      <TooltipTrigger render={button} />
      <TooltipPopup>{CURSOR_KEYCHAIN_COPY}</TooltipPopup>
    </Tooltip>
  );
}

function CursorEnableRow({
  environmentId,
  label,
  showEnvironment,
  onEnabled,
}: {
  readonly environmentId: EnvironmentId;
  readonly label: string;
  readonly showEnvironment: boolean;
  readonly onEnabled: () => void;
}) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-4 text-sm">
      <span className="flex min-w-0 items-center gap-2 text-sm text-foreground">
        <span
          aria-hidden
          className="size-2 shrink-0 rounded-full"
          style={{ backgroundColor: PROVIDER_PRESENTATION.cursor.color }}
        />
        <ProviderMark provider="cursor" className="size-4" />
        <span className="truncate">Cursor{showEnvironment ? ` · ${label}` : ""}</span>
      </span>
      <CursorEnableButton
        environmentId={environmentId}
        label={label}
        onEnabled={onEnabled}
        tooltip
      />
    </div>
  );
}

function CursorEnableLimits({
  environments,
  onEnabled,
}: {
  readonly environments: readonly EnvironmentUsageStatus[];
  readonly onEnabled: () => void;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-sm font-medium text-foreground">
        <ProviderInstanceIcon
          driverKind={ProviderDriverKind.make("cursor")}
          displayName="Cursor"
          indicatorBackground="var(--background)"
          className="size-5"
          iconClassName="size-4 text-foreground/80"
        />
        Cursor
      </h2>
      <div className="flex flex-col items-start gap-3 rounded-lg border border-border/60 p-4">
        <p className="text-xs text-muted-foreground">{CURSOR_KEYCHAIN_COPY}</p>
        <div className="flex flex-wrap gap-2">
          {environments.map((environment) => (
            <CursorEnableButton
              key={environment.environmentId}
              environmentId={environment.environmentId}
              label={environment.label}
              buttonText={environments.length > 1 ? `Turn on for ${environment.label}` : "Turn on"}
              onEnabled={onEnabled}
              tooltip={false}
            />
          ))}
        </div>
      </div>
    </section>
  );
}

/** Brand mark for the harness a row belongs to. */
function ProviderMark({
  provider,
  className,
}: {
  readonly provider: UsageProviderKind;
  readonly className: string;
}) {
  const presentation = PROVIDER_PRESENTATION[provider];
  return (
    <ProviderInstanceIcon
      driverKind={presentation.driverKind}
      displayName={presentation.label}
      iconClassName={className}
    />
  );
}

/** Mutes a figure that is still coming in. The delay keeps a quick answer from flashing. */
function figureClass(loading: boolean) {
  return cn("transition-opacity", loading && "opacity-40 delay-150");
}

function Metric({
  label,
  value,
  loading,
  title,
}: {
  readonly label: string;
  readonly value: string;
  readonly loading: boolean;
  readonly title?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5" title={title}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span
        className={cn("text-base font-medium text-foreground tabular-nums", figureClass(loading))}
      >
        {value}
      </span>
    </div>
  );
}

/**
 * Explains failed or incompatible environments and deduplicated transcripts.
 * Shown inside the environment filter so arriving results do not move the page.
 */
function UsageCoverageNotice({
  environments,
  duplicateSources,
  contractMismatches,
}: {
  readonly environments: readonly EnvironmentUsageStatus[];
  readonly duplicateSources: readonly string[];
  readonly contractMismatches: MergedUsage["contractMismatches"];
}) {
  const failed = environments.filter((environment) => environment.error !== null);
  const mismatchByEnvironment = new Map(
    contractMismatches.map((mismatch) => [mismatch.environmentId, mismatch]),
  );
  const incompatible = environments.flatMap((environment) => {
    const mismatch = mismatchByEnvironment.get(environment.environmentId);
    return mismatch === undefined ? [] : [{ environment, mismatch }];
  });
  if (failed.length === 0 && incompatible.length === 0 && duplicateSources.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-1 border-t border-border px-2 py-2 text-xs text-muted-foreground">
      {failed.map((environment) => (
        <span key={environment.label}>
          {environment.label}: {environment.error}
        </span>
      ))}
      {incompatible.map(({ environment, mismatch }) => (
        <span key={environment.environmentId}>
          {formatUsageContractMismatch(environment.label, mismatch)}
        </span>
      ))}
      {duplicateSources.length > 0 ? (
        <span>
          Counted one time when computers share the same chat folder: {duplicateSources.join(", ")}
        </span>
      ) : null}
    </div>
  );
}

/** Environment selection, with each environment's scan status in the menu. */
function UsageEnvironmentFilter({
  environments,
  selectedEnvironments,
  selectedEnvironmentIds,
  onSelectionChange,
  showUsageStatus,
  refreshing,
  isPartial,
  duplicateSources,
  contractMismatches,
  onOpenModelPrices,
}: {
  readonly environments: readonly EnvironmentUsageStatus[];
  readonly selectedEnvironments: readonly EnvironmentUsageStatus[];
  readonly selectedEnvironmentIds: ReadonlySet<EnvironmentId> | null;
  readonly onSelectionChange: (ids: ReadonlySet<EnvironmentId> | null) => void;
  readonly showUsageStatus: boolean;
  readonly refreshing: boolean;
  readonly isPartial: boolean;
  readonly duplicateSources: readonly string[];
  readonly contractMismatches: MergedUsage["contractMismatches"];
  readonly onOpenModelPrices: () => void;
}) {
  const allSelected = selectedEnvironmentIds === null;
  const label = allSelected
    ? "All computers"
    : selectedEnvironments.length === 1
      ? selectedEnvironments[0]!.label
      : `${selectedEnvironments.length} computers`;
  const hasIssue =
    selectedEnvironments.some((environment) => environment.error !== null) ||
    contractMismatches.length > 0;

  return (
    <Menu>
      <MenuTrigger render={<InlineButton />} className="group/usage-environment min-w-0 max-w-full">
        <WorkspaceBreadcrumbText title={label}>{label}</WorkspaceBreadcrumbText>
        <span className="flex size-3.5 shrink-0 items-center justify-center text-muted-foreground">
          {showUsageStatus && hasIssue ? (
            <CircleAlertIcon
              className="size-3.5 text-warning-foreground"
              aria-label="Some computers could not report usage"
            />
          ) : (
            <ChevronDownIcon className="size-3.5" aria-hidden />
          )}
        </span>
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuCheckboxItem
          checked={allSelected}
          closeOnClick={false}
          onCheckedChange={(checked) => onSelectionChange(checked ? null : new Set())}
        >
          All computers
        </MenuCheckboxItem>
        <MenuSeparator />
        {environments.map((environment) => {
          const checked =
            selectedEnvironmentIds === null ||
            selectedEnvironmentIds.has(environment.environmentId);
          const progress = usageEnvironmentProgress(environment, refreshing);
          const status =
            environment.error !== null
              ? "Not available"
              : environment.summary !== null &&
                  !isCompatibleUsageContractVersion(
                    environment.summary.contractVersion,
                    USAGE_CONTRACT_VERSION,
                  )
                ? "Update needed"
                : !environment.isConnected
                  ? "Connecting…"
                  : progress.phase === "loading"
                    ? "Scanning…"
                    : progress.phase === "stale"
                      ? "Refreshing…"
                      : progress.phase === "partway"
                        ? updatingProvidersLabel(progress.providers, providerLabel)
                        : "Ready";
          return (
            <MenuCheckboxItem
              key={environment.environmentId}
              checked={checked}
              closeOnClick={false}
              onCheckedChange={(nextChecked) => {
                const next = new Set(selectedEnvironments.map((entry) => entry.environmentId));
                if (nextChecked) next.add(environment.environmentId);
                else next.delete(environment.environmentId);
                onSelectionChange(next.size === environments.length ? null : next);
              }}
            >
              <span className="flex min-w-0 items-center gap-3">
                <span className="min-w-0 flex-1 truncate">{environment.label}</span>
                {showUsageStatus ? (
                  <span
                    className={cn(
                      "shrink-0 text-xs text-muted-foreground",
                      environment.error !== null && "text-destructive",
                    )}
                  >
                    {status}
                  </span>
                ) : null}
              </span>
            </MenuCheckboxItem>
          );
        })}
        {environments.length === 0 ? (
          <p className="px-2 py-2 text-xs text-muted-foreground">
            No computers connected. Connect a computer to see usage.
          </p>
        ) : null}
        {showUsageStatus && isPartial ? (
          <p className="px-2 py-2 text-xs text-muted-foreground">
            Totals are not complete while the selected computers scan.
          </p>
        ) : null}
        {showUsageStatus ? (
          <UsageCoverageNotice
            environments={selectedEnvironments}
            duplicateSources={duplicateSources}
            contractMismatches={contractMismatches}
          />
        ) : null}
        <MenuSeparator />
        <MenuItem onClick={onOpenModelPrices}>
          <SlidersHorizontalIcon aria-hidden />
          Model prices
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}

/** Provider visibility shared by every tab. Stored as the hidden set. */
function UsageProviderFilter({
  hiddenProviders,
  onChange,
}: {
  readonly hiddenProviders: ReadonlySet<UsageProviderKind>;
  readonly onChange: (hiddenProviders: readonly UsageProviderKind[]) => void;
}) {
  const visible = PROVIDER_ORDER.filter((provider) => !hiddenProviders.has(provider));
  const label =
    visible.length === PROVIDER_ORDER.length
      ? "All AI services"
      : visible.length === 0
        ? "No AI services"
        : visible.length === 1
          ? PROVIDER_PRESENTATION[visible[0]!].label
          : `${visible.length} AI services`;

  return (
    <Menu>
      <MenuTrigger render={<InlineButton />} className="group/usage-provider min-w-0 max-w-full">
        <span title={label} className="min-w-0 truncate">
          {label}
        </span>
        <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuCheckboxItem
          checked={hiddenProviders.size === 0}
          closeOnClick={false}
          onCheckedChange={(checked) => onChange(checked ? [] : PROVIDER_ORDER)}
        >
          All AI services
        </MenuCheckboxItem>
        <MenuSeparator />
        {PROVIDER_ORDER.map((provider) => (
          <MenuCheckboxItem
            key={provider}
            checked={!hiddenProviders.has(provider)}
            closeOnClick={false}
            onCheckedChange={(checked) =>
              onChange(
                PROVIDER_ORDER.filter((entry) =>
                  entry === provider ? !checked : hiddenProviders.has(entry),
                ),
              )
            }
          >
            <span className="flex min-w-0 items-center gap-2">
              <ProviderMark provider={provider} className="size-3.5" />
              <span className="truncate">{PROVIDER_PRESENTATION[provider].label}</span>
            </span>
          </MenuCheckboxItem>
        ))}
      </MenuPopup>
    </Menu>
  );
}

/**
 * Stand-in with the loaded page's shape, using the shared `Skeleton` bars so it
 * breathes with the same `animate-skeleton` pulse as every other loading state.
 * Replaced by results as soon as the first environment answers.
 */
function UsageSkeleton() {
  return (
    <>
      <section className="grid gap-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1">
            <Skeleton className="h-10 w-36" />
            <Skeleton className="h-4 w-32" />
          </div>
          {PROVIDER_ORDER.map((provider) => (
            <div key={provider} className="flex flex-col gap-1">
              <div className="flex min-h-5 items-center justify-between gap-4">
                <span className="flex items-center gap-2">
                  <Skeleton shape="pill" className="size-2 shrink-0" />
                  <Skeleton shape="pill" className="size-4 shrink-0" />
                  <Skeleton className="h-3.5 w-20" />
                </span>
                <Skeleton className="h-3.5 w-14" />
              </div>
              <Skeleton className="h-4 w-36" />
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-3">
          <Skeleton className="h-5 w-24" />
          <div className="flex flex-col gap-1">
            <Skeleton className="ml-16 h-56" />
            <Skeleton className="ml-16 h-4" />
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-foreground">Totals</h2>
        <MetricSkeletons
          labels={[
            "Text processed (includes reused text)",
            "New text",
            "Reused text sent",
            "New text sent",
            "Text the AI wrote",
            "Thinking",
            "Money saved by reusing text (public prices)",
          ]}
        />
      </section>

      <section className="grid gap-x-12 gap-y-8 lg:grid-cols-2">
        <div className="flex flex-col gap-2.5">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-2" />
          <Skeleton className="h-4 w-72" />
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-medium text-foreground">Breakdown</h2>
          <Skeleton shape="card" className="h-7 w-28" />
        </div>
        <Skeleton className="h-44" />
      </section>
    </>
  );
}

function MetricSkeletons({ labels }: { readonly labels: readonly string[] }) {
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-4 py-1 md:grid-cols-4">
      {labels.map((label) => (
        <div key={label} className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">{label}</span>
          <Skeleton className="h-6 w-16" />
        </div>
      ))}
    </div>
  );
}
