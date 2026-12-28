import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import {
  contextWindowFigures,
  formatTokenCount,
  usedPercentLabel,
} from "../../lib/usageLimitsPopover";
import { cn } from "../../lib/utils";
import { useThreadContextBreakdown } from "../../state/queries";
import { Dialog, DialogPanel, DialogPopup } from "../ui/dialog";
import { barSegments, formatWindowPercent } from "./ContextBreakdown.logic";
import { deriveTrimSuggestions } from "./ContextTrim.logic";
import { deriveWasteFindings } from "./ContextWaste.logic";
import { DetailedContextBreakdownView } from "./DetailedContextBreakdownView";
import { UsageBar } from "./PlanUsageLimits";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import type { ThreadDetailsUsageProps } from "./ThreadDetailsUsage";

const MAX_TRIM_ROWS = 3;
const TRIM_KIND_LABEL = {
  mcp: "Tool",
  skill: "Skill",
  agent: "Helper",
  memory: "File",
  "tool-results": "Shorten:",
} as const;

/** One row: color mark, name, tokens and share of the window. `~` marks an estimate. */
function CategoryRow(props: {
  readonly fill: string;
  readonly name: string;
  readonly tokens: number | null;
  readonly share: string;
  readonly estimated?: boolean;
  readonly muted?: boolean;
}) {
  return (
    <li className="flex min-w-0 items-center gap-2 text-2xs">
      <span aria-hidden className={cn("size-2 shrink-0 rounded-xs", props.fill)} />
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          props.muted ? "text-muted-foreground" : "text-foreground",
        )}
      >
        {props.name}
      </span>
      <span className="shrink-0 tabular-nums text-muted-foreground">
        {props.tokens === null
          ? ""
          : `${props.estimated ? "~" : ""}${formatTokenCount(props.tokens)}`}
      </span>
      <span className="w-10 shrink-0 text-right tabular-nums text-muted-foreground">
        {props.share}
      </span>
    </li>
  );
}

/** A count row that opens into its items, for example "MCP tools 32". */
function ExpandableList(props: {
  readonly label: string;
  readonly items: ReadonlyArray<{
    readonly key: string;
    readonly name: ReactNode;
    readonly tokens: number;
    readonly estimated?: boolean;
  }>;
}) {
  const [open, setOpen] = useState(false);
  if (props.items.length === 0) return null;
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
  return (
    <li className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-w-0 cursor-pointer items-center gap-1 rounded text-left text-2xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <Chevron aria-hidden className="size-3 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{props.label}</span>
        <span className="shrink-0 tabular-nums">{props.items.length}</span>
      </button>
      {open ? (
        <ul className="mt-0.5 mb-1 flex max-h-56 flex-col gap-0.5 overflow-y-auto pl-4">
          {props.items.map((item) => (
            <li
              key={item.key}
              className="flex min-w-0 items-center gap-2 text-2xs text-muted-foreground"
            >
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              <span className="shrink-0 tabular-nums">
                {item.estimated ? "~" : ""}
                {formatTokenCount(item.tokens)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

const fileName = (path: string) => path.split(/[\\/]/).at(-1) ?? path;

// usedTokens at the last breakdown read, per chat. A switch back to a chat whose usage did not
// change reuses the cached read (up to 175 KB) instead of fetching it again.
const breakdownReadAtTokens = new Map<string, number>();

/** What fills the context: categories, then reserved and free space, then lists to open. */
function ContextBreakdownRows({
  environmentId,
  threadId,
  usedTokens,
  contextWindow,
  onOpenDetails,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly usedTokens: number;
  readonly contextWindow: ThreadDetailsUsageProps["contextWindow"];
  readonly onOpenDetails: () => void;
}) {
  const query = useThreadContextBreakdown({ environmentId, threadId });
  const { refresh } = query;
  // Re-read after each reported usage change so the split follows the conversation.
  useEffect(() => {
    const key = `${environmentId}:${threadId}`;
    if (breakdownReadAtTokens.get(key) === usedTokens) return;
    breakdownReadAtTokens.delete(key);
    breakdownReadAtTokens.set(key, usedTokens);
    if (breakdownReadAtTokens.size > 200) {
      breakdownReadAtTokens.delete(breakdownReadAtTokens.keys().next().value!);
    }
    refresh();
  }, [environmentId, threadId, usedTokens, refresh]);
  const data = query.data;
  const segments = data ? barSegments(data.categories, data.maxTokens) : [];
  const trim = data ? deriveTrimSuggestions(data) : [];
  const waste = data ? deriveWasteFindings(data) : [];
  if (!data || segments.length === 0) return <ProviderTokenRows usage={contextWindow} />;
  const max = data.maxTokens;
  const used = segments.filter((segment) => segment.kind === "used" && segment.tokens > 0);
  const reserved = segments.filter(
    (segment) => segment.kind === "buffer" || segment.kind === "free",
  );
  const deferred = segments.filter((segment) => segment.kind === "deferred" && segment.tokens > 0);
  const anyEstimate = segments.some((segment) => segment.estimated);
  const memoryFiles = data.files.filter((file) => file.origin === "memory");
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-1.5 w-full gap-px overflow-hidden rounded-full bg-muted-foreground/15">
        {segments
          .filter((segment) => segment.width > 0)
          .map((segment) => (
            <div
              key={segment.name}
              className={cn(segment.fill, "min-w-0.5")}
              style={{ width: `${segment.width}%` }}
            />
          ))}
      </div>
      <ul className="flex flex-col gap-1">
        {used.map((segment) => (
          <CategoryRow
            key={segment.name}
            fill={segment.fill}
            name={segment.name}
            tokens={segment.tokens}
            share={formatWindowPercent(segment.tokens, max)}
            estimated={segment.estimated}
          />
        ))}
      </ul>
      {reserved.length + deferred.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {reserved.map((segment) => (
            <CategoryRow
              key={segment.name}
              fill={segment.kind === "free" ? "bg-muted-foreground/15" : segment.fill}
              name={segment.name}
              tokens={segment.tokens}
              share={formatWindowPercent(segment.tokens, max)}
              estimated={segment.estimated}
              muted
            />
          ))}
          {deferred.map((segment) => (
            <CategoryRow
              key={segment.name}
              fill="bg-transparent border border-muted-foreground/30"
              name={segment.name}
              tokens={segment.tokens}
              share="–"
              estimated={segment.estimated}
              muted
            />
          ))}
        </ul>
      ) : null}
      {/* Only Claude reports the categories itself. Other providers add their exact token types. */}
      {data.source === "provider" ? null : <ProviderTokenRows usage={contextWindow} />}
      <ul className="flex flex-col gap-0.5">
        <ExpandableList
          label="MCP tools"
          items={data.mcpTools.map((tool) => ({
            key: `${tool.server}:${tool.name}`,
            name: tool.name,
            tokens: tool.tokens,
          }))}
        />
        <ExpandableList
          label="Memory files"
          items={memoryFiles.map((file) => ({
            key: file.path,
            name: fileName(file.path),
            tokens: file.tokens,
            estimated: file.estimated,
          }))}
        />
        <ExpandableList
          label="Skills"
          items={data.skills.map((skill) => ({
            key: `${skill.source}:${skill.name}`,
            name: skill.name,
            tokens: skill.tokens,
          }))}
        />
        <ExpandableList
          label="Custom agents"
          items={data.agents.map((agent) => ({
            key: `${agent.source}:${agent.name}`,
            name: agent.name,
            tokens: agent.tokens,
          }))}
        />
        <ExpandableList
          label="Trim: loaded every turn"
          items={trim.slice(0, MAX_TRIM_ROWS).map((item) => ({
            key: item.key,
            name: `${TRIM_KIND_LABEL[item.kind]} ${item.label}${item.unused ? " (not used in this chat)" : ""}`,
            tokens: item.tokens,
            estimated: item.estimated,
          }))}
        />
        <ExpandableList
          label="Waste: repeated work"
          items={waste.map((item) => ({
            key: item.key,
            name: item.label,
            tokens: item.tokens,
            estimated: true,
          }))}
        />
      </ul>
      <div className="flex items-center justify-between gap-2 text-2xs text-muted-foreground">
        <span>{anyEstimate ? "~ estimated" : ""}</span>
        <button
          type="button"
          onClick={onOpenDetails}
          className="cursor-pointer transition-colors hover:text-foreground"
        >
          See the full list
        </button>
      </div>
    </div>
  );
}

/** Exact token types the provider sent for the last turn. Codex and similar providers report these. */
function ProviderTokenRows({
  usage,
}: {
  readonly usage: ThreadDetailsUsageProps["contextWindow"];
}) {
  if (!usage) return null;
  const rows = [
    ["Input", usage.lastInputTokens ?? usage.inputTokens],
    ["Cached input", usage.lastCachedInputTokens ?? usage.cachedInputTokens],
    ["Output", usage.lastOutputTokens ?? usage.outputTokens],
    ["Reasoning", usage.lastReasoningOutputTokens ?? usage.reasoningOutputTokens],
  ].filter((row): row is [string, number] => typeof row[1] === "number" && row[1] > 0);
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-2xs text-muted-foreground">Last reply, reported by the AI service</span>
      <ul className="flex flex-col gap-1">
        {rows.map(([name, tokens]) => (
          <CategoryRow key={name} fill="bg-foreground/60" name={name} tokens={tokens} share="" />
        ))}
      </ul>
    </div>
  );
}

/** Context: percent used, tokens of the window, and what fills it. */
export function ThreadDetailsContext({ usage }: { readonly usage: ThreadDetailsUsageProps }) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { environmentId, threadId } = usage;
  const figures = contextWindowFigures(usage.contextWindow);
  const percent =
    figures.state === "reported" && figures.usedPercent != null
      ? usedPercentLabel(figures.usedPercent)
      : null;
  const tokens =
    figures.state === "reported"
      ? `${formatTokenCount(figures.usedTokens)} / ${figures.maxTokens ? formatTokenCount(figures.maxTokens) : "unlimited"}`
      : figures.state === "pending"
        ? `0 / ${formatTokenCount(figures.maxTokens)}`
        : null;
  const model = usage.modelLabel || "No model selected";

  return (
    <ThreadDetailsSection headingId="thread-details-context-heading" title="Context">
      <div className="flex flex-col gap-2 px-2.5">
        <div className="flex min-w-0 items-baseline gap-2 text-xs">
          <span className="font-medium text-foreground tabular-nums">
            {percent === null ? "Not measured yet" : `${percent}% used`}
          </span>
          <span className="ms-auto shrink-0 tabular-nums text-muted-foreground">{tokens}</span>
        </div>
        <div className="flex min-w-0 items-center gap-1.5 text-2xs text-muted-foreground">
          <span className="min-w-0 truncate">{model}</span>
          {usage.effortLabel ? <span className="shrink-0">{usage.effortLabel}</span> : null}
        </div>
        {threadId && figures.state === "reported" ? (
          <ContextBreakdownRows
            environmentId={environmentId}
            threadId={threadId}
            usedTokens={figures.usedTokens}
            contextWindow={usage.contextWindow}
            onOpenDetails={() => setDetailsOpen(true)}
          />
        ) : (
          <UsageBar
            fill="used"
            usedPercent={percent ?? 0}
            label={`Context: ${percent ?? 0}% used`}
            className="h-1.5 bg-muted-foreground/15"
          />
        )}
      </div>
      {threadId ? (
        <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
          <DialogPopup className="max-w-2xl">
            <DialogPanel>
              <DetailedContextBreakdownView
                environmentId={environmentId}
                threadId={threadId}
                onBack={() => setDetailsOpen(false)}
              />
            </DialogPanel>
          </DialogPopup>
        </Dialog>
      ) : null}
    </ThreadDetailsSection>
  );
}
