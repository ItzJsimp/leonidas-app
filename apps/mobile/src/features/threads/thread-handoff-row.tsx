import * as Dialog from "../../components/ui/Dialog";
import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { resolveHandoffEndpoints, type HandoffEndpoints } from "@t3tools/client-runtime/handoff";
import {
  normalizeProviderAccentColor,
  resolveProviderInstanceDisplayName,
  shouldShowInstanceBadge,
} from "@t3tools/client-runtime/state/provider-instance-display";
import type {
  EnvironmentId,
  OrchestrationV2ProjectedTurnItem,
  ProviderInstanceId,
  ServerProvider,
} from "@t3tools/contracts";
import { DateTime } from "effect";
import { Atom } from "effect/reactivity";
import { useMemo, useState, type ReactNode } from "react";
import { Pressable, View, type ColorValue } from "react-native";
import { AppText as Text } from "../../components/ui/AppText";
import { SymbolView } from "../../components/ui/AppSymbol";
import { ProviderIcon, ProviderInstanceIcon } from "../../components/ProviderIcon";
import { environmentThreadDetails } from "../../state/threads";
import { serverEnvironment } from "../../state/server";
import { ThreadContextDivider } from "./thread-context-divider";
import { formatHandoffTokens, resolveHandoffSessionPosition } from "./thread-handoff-session";

type HandoffProvider = ServerProvider & {
  readonly driverKind: ServerProvider["driver"];
  readonly acpRegistryAgentId: string | undefined;
};

function handoffEndpointsAtom(
  environmentId: EnvironmentId,
  { item, sourceThreadId }: OrchestrationV2ProjectedTurnItem,
) {
  let previous: ReturnType<typeof resolveHandoffEndpoints> | null = null;
  const ref = scopeThreadRef(environmentId, sourceThreadId);
  return Atom.make((get) => {
    if (item.type !== "handoff") return null;
    const projection = get(environmentThreadDetails.threadAtom(ref))?.projection;
    const next = resolveHandoffEndpoints(item, projection?.runs ?? []);
    // Run activity changes frequently; only endpoint changes affect this row.
    if (JSON.stringify(next) !== JSON.stringify(previous)) previous = next;
    return previous;
  });
}

function handoffPositionAtom(
  environmentId: EnvironmentId,
  { item, sourceThreadId }: OrchestrationV2ProjectedTurnItem,
) {
  let previous: ReturnType<typeof resolveHandoffSessionPosition> | null = null;
  const ref = scopeThreadRef(environmentId, sourceThreadId);
  return Atom.make((get) => {
    const items = get(environmentThreadDetails.threadAtom(ref))?.projection?.turnItems ?? [];
    const next = resolveHandoffSessionPosition(
      items.map((entry) => ({
        id: entry.id,
        type: entry.type,
        ...("strategy" in entry && typeof entry.strategy === "string"
          ? { strategy: entry.strategy }
          : {}),
      })),
      item.id,
    );
    if (
      previous === null ||
      previous.fromSession !== next.fromSession ||
      previous.totalSessions !== next.totalSessions
    ) {
      previous = next;
    }
    return previous;
  });
}

function formatHandoffTime(item: { completedAt: DateTime.Utc | null; updatedAt: DateTime.Utc }) {
  const date = new Date(DateTime.formatIso(item.completedAt ?? item.updatedAt));
  return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
}

function HandoffSessionCard(props: {
  projectedItem: OrchestrationV2ProjectedTurnItem;
  environmentId: EnvironmentId;
  iconColor: ColorValue;
  renderBrief: (markdown: string) => ReactNode;
}) {
  const { item } = props.projectedItem;
  const positionAtom = useMemo(
    () => handoffPositionAtom(props.environmentId, props.projectedItem),
    [props.environmentId, props.projectedItem],
  );
  const position = useAtomValue(positionAtom);
  const [open, setOpen] = useState(true);
  if (item.type !== "handoff") return null;
  const brief = item.brief;
  const meta = [
    brief ? `${brief.turnCount} turns` : null,
    brief
      ? `${formatHandoffTokens(brief.tokensBefore)} to ${formatHandoffTokens(brief.briefTokens)} tokens`
      : null,
    `handed off at ${formatHandoffTime(item)}`,
  ]
    .filter((part) => part !== null)
    .join(" · ");
  const summary = item.summary?.trim() ?? "";
  return (
    <View className="mb-3 w-full max-w-full gap-2 rounded-lg bg-subtle px-3 py-2">
      <View className="flex-row items-center gap-2">
        <SymbolView
          name="arrow.left.arrow.right"
          size={12}
          tintColor={props.iconColor}
          type="monochrome"
        />
        <Text className="min-w-0 flex-1 font-t3-medium text-sm text-foreground">
          Continued from session {position.fromSession} of {position.totalSessions}
        </Text>
        {summary.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => setOpen((current) => !current)}
          >
            <Text className="text-xs text-foreground-muted">{open ? "Hide" : "Show"}</Text>
          </Pressable>
        ) : null}
      </View>
      <Text className="text-xs text-foreground-muted">{meta}</Text>
      {open && summary.length > 0 ? <View>{props.renderBrief(summary)}</View> : null}
    </View>
  );
}

export function ThreadHandoffRow(props: {
  environmentId: EnvironmentId;
  projectedItem: OrchestrationV2ProjectedTurnItem;
  iconColor: ColorValue;
  surfaceColor: string;
  renderBrief: (markdown: string) => ReactNode;
}) {
  const { item } = props.projectedItem;
  const endpointsAtom = useMemo(
    () => handoffEndpointsAtom(props.environmentId, props.projectedItem),
    [props.environmentId, props.projectedItem],
  );
  const endpoints = useAtomValue(endpointsAtom);
  if (item.type === "handoff" && item.strategy === "agent_brief") {
    return (
      <HandoffSessionCard
        projectedItem={props.projectedItem}
        environmentId={props.environmentId}
        iconColor={props.iconColor}
        renderBrief={props.renderBrief}
      />
    );
  }
  if (item.type !== "handoff" || endpoints === null) return null;
  const color = item.status === "failed" ? "#e11d48" : props.iconColor;
  return (
    <ThreadHandoffDivider
      environmentId={props.environmentId}
      endpoints={endpoints}
      iconColor={color}
      surfaceColor={props.surfaceColor}
      label="Context handoff"
      failed={item.status === "failed"}
    />
  );
}

export function ThreadHandoffDivider(props: {
  environmentId: EnvironmentId;
  endpoints: HandoffEndpoints;
  iconColor: ColorValue;
  surfaceColor: string;
  label: string;
  failed?: boolean;
}) {
  const config = useAtomValue(serverEnvironment.configValueAtom(props.environmentId));
  const { endpoints } = props;
  const endpointProps = {
    providers: (config?.providers ?? []).map((provider) => {
      const rawConfig = config?.settings.providerInstances[provider.instanceId]?.config;
      const instanceConfig =
        rawConfig !== null && typeof rawConfig === "object"
          ? (rawConfig as Readonly<Record<string, unknown>>)
          : null;
      const agentId = instanceConfig?.source === "local" ? undefined : instanceConfig?.agentId;
      return {
        ...provider,
        driverKind: provider.driver,
        accentColor: normalizeProviderAccentColor(provider.accentColor),
        acpRegistryAgentId: typeof agentId === "string" ? agentId.trim() || undefined : undefined,
      };
    }),
    surfaceColor: props.surfaceColor,
  };
  return (
    <ThreadContextDivider
      label={props.label}
      icon="arrow.left.arrow.right"
      iconColor={props.iconColor}
      failed={props.failed}
    >
      <View className="flex-row flex-wrap items-center justify-center gap-1.5">
        {endpoints.from.map((endpoint, index) => (
          <View
            key={`${endpoint.instanceId}:${endpoint.model ?? ""}`}
            className="max-w-full flex-row items-center"
          >
            <HandoffEndpoint {...endpoint} {...endpointProps} />
            {index < endpoints.from.length - 1 ? (
              <Text accessible={false} className="text-xs text-foreground-muted">
                ,
              </Text>
            ) : null}
          </View>
        ))}
        {endpoints.from.length > 0 ? (
          <SymbolView name="arrow.right" size={12} tintColor={props.iconColor} />
        ) : null}
        <HandoffEndpoint {...endpoints.to} {...endpointProps} />
      </View>
    </ThreadContextDivider>
  );
}

function HandoffEndpoint(props: {
  instanceId: ProviderInstanceId;
  model?: string | undefined;
  providers: ReadonlyArray<HandoffProvider>;
  surfaceColor: string;
}) {
  const provider = props.providers.find((candidate) => candidate.instanceId === props.instanceId);
  const model = provider?.models.find((candidate) => candidate.slug === props.model);
  const label =
    model?.shortName ??
    model?.name ??
    props.model ??
    (provider ? resolveProviderInstanceDisplayName(provider) : props.instanceId);
  const showBadge = provider !== undefined && shouldShowInstanceBadge(provider, props.providers);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Show AI account"
      className="min-h-6 max-w-full flex-row items-center justify-center gap-1.5"
      hitSlop={{ top: 8, bottom: 8 }}
      onPress={() =>
        Dialog.alert(
          label,
          provider ? resolveProviderInstanceDisplayName(provider) : props.instanceId,
        )
      }
    >
      {showBadge && provider !== undefined ? (
        <ProviderInstanceIcon
          provider={provider.driver}
          iconUrl={provider.iconUrl}
          size={14}
          displayName={resolveProviderInstanceDisplayName(provider)}
          accentColor={provider.accentColor}
          showBadge
          surfaceColor={props.surfaceColor}
        />
      ) : (
        <ProviderIcon
          provider={provider?.driver ?? props.instanceId}
          iconUrl={provider?.iconUrl}
          size={12}
        />
      )}
      <Text numberOfLines={1} className="shrink text-xs text-foreground-muted">
        {label}
      </Text>
    </Pressable>
  );
}
