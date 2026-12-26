import { useNavigate } from "@tanstack/react-router";
import { CircleCheckIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { useUrlChoice } from "~/hooks/useUrlState";
import { Button } from "~/components/ui/button";
import { Kbd } from "~/components/ui/kbd";
import { useEventFeedStore } from "~/eventFeedStore";
import { useNowMinute } from "~/hooks/useNowMinute";
import { cn } from "~/lib/utils";
import { observeResize } from "~/lib/observeResize";
import { useThreadShells } from "~/state/entities";
import { useEnvironmentQuery } from "~/state/query";
import { subagentSpawnApprovalsLive } from "~/state/subagents";

import { plainEventTitle } from "../../twoState/eventText";
import {
  QUEUE_FILTERS,
  applySkipOrder,
  buildQueueItems,
  filterQueue,
  nextQueueIndex,
  pushCleared,
  queueAge,
  queueChatCount,
  queueCounts,
  reconcileSelection,
  type ClearedEntry,
  type QueueFilter,
  type QueueItem,
} from "./approvalQueue.logic";
import {
  ItemIcon,
  KIND_LABEL,
  KindChip,
  PeekActions,
  PeekBody,
  ThreadPill,
  usePeek,
  type PeekModel,
} from "./ApprovalQueuePeek";
import { useInboxFeed } from "./useInboxFeed";

/** Below this width the queue becomes the phone card stack. */
const PHONE_WIDTH = 640;

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

function QueueRow({
  item,
  selected,
  now,
  onSelect,
}: {
  readonly item: QueueItem;
  readonly selected: boolean;
  readonly now: number;
  readonly onSelect: () => void;
}) {
  return (
    <button
      type="button"
      data-queue-id={item.id}
      aria-current={selected ? "true" : undefined}
      onClick={onSelect}
      className={cn(
        "grid w-full grid-cols-[28px_1fr_auto] items-start gap-3 border-b border-border px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        selected ? "bg-sidebar-row-selected" : "hover:bg-accent/40",
      )}
    >
      <span
        className={cn(
          "flex size-7 items-center justify-center rounded-lg bg-surface-raised text-muted-foreground",
          item.kind === "failed" && "text-error-foreground",
        )}
      >
        <ItemIcon item={item} className="size-4" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{plainEventTitle(item.title)}</span>
        <span className="mt-1.5 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          {item.threadTitle ? <ThreadPill title={item.threadTitle} /> : null}
          <KindChip kind={item.kind} />
        </span>
      </span>
      <span className="flex flex-col items-end gap-1.5 text-xs text-muted-foreground tabular-nums">
        {queueAge(item.at, now)}
        {selected && item.kind === "approval" ? <Kbd>A</Kbd> : null}
      </span>
    </button>
  );
}

function QueueEmpty() {
  const navigate = useNavigate();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <span className="flex size-10 items-center justify-center rounded-xl bg-surface-raised text-muted-foreground">
        <CircleCheckIcon aria-hidden className="size-5" />
      </span>
      <h2 className="text-sm font-medium">Nothing is waiting for you</h2>
      <p className="max-w-sm text-xs text-muted-foreground">
        When an agent needs a yes, an answer or a review, it shows up here. You can clear each one
        in a single place.
      </p>
      <Button
        size="sm"
        variant="outline"
        className="min-h-11 sm:min-h-8"
        onClick={() => void navigate({ to: "/" })}
      >
        Open Chat
      </Button>
    </div>
  );
}

/** Everything that waits for the user, in one queue with a peek pane (desktop) or card (phone). */
export function ApprovalQueueView() {
  const feed = useInboxFeed();
  const marks = useEventFeedStore((store) => store.marks);
  const threads = useThreadShells();
  const spawnQuery = useEnvironmentQuery(
    feed.environmentId
      ? subagentSpawnApprovalsLive({ environmentId: feed.environmentId, input: {} })
      : null,
  );
  const minute = useNowMinute();
  const now = Date.parse(`${minute}Z`);

  const [filter, setFilter] = useUrlChoice(
    "queue",
    QUEUE_FILTERS.map((item) => item.id),
    "all",
  );
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [lastIndex, setLastIndex] = useState(0);
  const [skipped, setSkipped] = useState<ReadonlyArray<string>>([]);
  const [cleared, setCleared] = useState<ReadonlyArray<ClearedEntry>>([]);
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const [phone, setPhone] = useState(() => window.innerWidth < PHONE_WIDTH);
  const peekRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!frame) return;
    return observeResize(frame, (entries) => {
      const width = entries.at(-1)?.contentRect.width;
      if (width !== undefined) setPhone(width < PHONE_WIDTH);
    });
  }, [frame]);

  const all = buildQueueItems({
    threads,
    spawnApprovals: spawnQuery.data ?? [],
    events: feed.events,
    marks,
  });
  const counts = queueCounts(all);
  const items = applySkipOrder(filterQueue(all, filter), skipped);
  const activeId = reconcileSelection(items, selectedId, lastIndex);
  const index = items.findIndex((item) => item.id === activeId);
  const selected = index >= 0 ? items[index] : undefined;

  const onCleared = (item: QueueItem, label: string) => {
    setCleared((history) => pushCleared(history, { id: item.id, label, at: Date.now() }));
  };
  const peek = usePeek(selected, feed.environmentId, onCleared);

  const select = (id: string) => {
    setSelectedId(id);
    setLastIndex(
      Math.max(
        0,
        items.findIndex((item) => item.id === id),
      ),
    );
  };
  const skip = () => {
    if (!selected || items.length < 2) return;
    const next = items[index + 1] ?? items[0];
    setSkipped((ids) => [...ids.filter((id) => id !== selected.id), selected.id].slice(-50));
    if (next) select(next.id);
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const target = nextQueueIndex(key, Math.max(index, 0), items.length);
    if (target !== null) {
      event.preventDefault();
      const next = items[target];
      if (next) {
        select(next.id);
        document
          .querySelector<HTMLElement>(`[data-queue-id="${CSS.escape(next.id)}"]`)
          ?.scrollIntoView({ block: "nearest" });
      }
    } else if (key === "s") {
      event.preventDefault();
      skip();
    } else if (key === "a" && peek?.decidable && !peek.busy) {
      event.preventDefault();
      peek.approve();
    } else if (key === " " && !phone) {
      event.preventDefault();
      peekRef.current?.focus();
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const summary =
    counts.all === 0
      ? "Nothing waiting"
      : `${counts.all} waiting across ${queueChatCount(all)} ${queueChatCount(all) === 1 ? "chat" : "chats"}`;

  return (
    <div
      ref={setFrame}
      data-testid="approval-queue"
      className="-m-4 flex h-[calc(100%+2rem)] min-h-0 flex-col border-t border-border"
    >
      <p className="sr-only" aria-live="polite">
        {summary}
      </p>
      {all.length === 0 ? (
        <QueueEmpty />
      ) : phone ? (
        <PhoneQueue
          items={items}
          counts={counts}
          filter={filter}
          onFilter={setFilter}
          index={index}
          selected={selected}
          peek={peek}
          now={now}
          onSelect={select}
          onSkip={skip}
          summary={summary}
        />
      ) : (
        <div className="flex min-h-0 flex-1">
          <section
            aria-label="Approval queue"
            className="flex min-h-0 w-[min(600px,50%)] shrink-0 flex-col border-r border-border"
          >
            <div className="flex items-center gap-2 border-b border-border px-4 py-3">
              <div role="group" aria-label="Filter queue" className="flex flex-wrap gap-1.5">
                {QUEUE_FILTERS.map((entry) => (
                  <FilterPill
                    key={entry.id}
                    label={entry.label}
                    count={counts[entry.id]}
                    active={filter === entry.id}
                    onClick={() => setFilter(entry.id)}
                  />
                ))}
              </div>
              <span className="ml-auto whitespace-nowrap text-xs text-muted-foreground tabular-nums">
                {summary}
              </span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {items.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-muted-foreground">
                  Nothing in this filter.
                </p>
              ) : (
                items.map((item) => (
                  <QueueRow
                    key={item.id}
                    item={item}
                    selected={item.id === activeId}
                    now={now}
                    onSelect={() => select(item.id)}
                  />
                ))
              )}
              {cleared.length > 0 ? (
                <section aria-label="Cleared today" className="px-4 pb-3 pt-5">
                  <h3 className="mb-2 flex justify-between text-2xs font-medium uppercase tracking-wide text-muted-foreground">
                    Cleared today
                    <span className="tabular-nums normal-case tracking-normal">
                      {cleared.length}
                    </span>
                  </h3>
                  <ul className="text-xs text-muted-foreground">
                    {cleared.map((entry) => (
                      <li key={entry.id} className="flex h-8 items-center gap-3">
                        <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                        <span className="tabular-nums">
                          {new Date(entry.at).toLocaleTimeString("en-US", {
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
            <div className="flex h-10 shrink-0 items-center gap-4 border-t border-border px-4 text-xs text-muted-foreground">
              <span>
                <Kbd>J</Kbd> <Kbd>K</Kbd> move
              </span>
              <span>
                <Kbd>Space</Kbd> peek
              </span>
              <span>
                <Kbd>A</Kbd> approve
              </span>
              <span>
                <Kbd>S</Kbd> skip
              </span>
            </div>
          </section>
          <section
            ref={peekRef}
            tabIndex={-1}
            aria-label="Peek"
            className="flex min-h-0 min-w-0 flex-1 flex-col outline-none"
          >
            {selected && peek ? (
              <>
                <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-5">
                  <PeekBody item={selected} peek={peek} now={now} header />
                </div>
                <PeekActions item={selected} peek={peek} onSkip={skip} phone={false} />
              </>
            ) : (
              <p className="m-auto px-6 text-sm text-muted-foreground">
                Pick an item to see what it needs.
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function FilterPill({
  label,
  count,
  active,
  onClick,
}: {
  readonly label: string;
  readonly count: number;
  readonly active: boolean;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-full sm:min-h-0 sm:h-6.5 border border-input px-2.5 text-xs tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        active
          ? "bg-surface-raised text-foreground"
          : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
      <span className={active ? "font-medium" : undefined}>{count}</span>
    </button>
  );
}

function PhoneQueue({
  items,
  counts,
  filter,
  onFilter,
  index,
  selected,
  peek,
  now,
  onSelect,
  onSkip,
  summary,
}: {
  readonly items: ReadonlyArray<QueueItem>;
  readonly counts: Record<QueueFilter, number>;
  readonly filter: QueueFilter;
  readonly onFilter: (filter: QueueFilter) => void;
  readonly index: number;
  readonly selected: QueueItem | undefined;
  readonly peek: PeekModel | null;
  readonly now: number;
  readonly onSelect: (id: string) => void;
  readonly onSkip: () => void;
  readonly summary: string;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 px-4 pt-3 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {items.length === 0 ? "0" : index + 1} of {items.length}
        </span>
        <span className="truncate tabular-nums">{summary}</span>
      </div>
      <div
        role="group"
        aria-label="Filter queue"
        className="flex gap-1.5 overflow-x-auto px-4 pt-3"
      >
        {QUEUE_FILTERS.map((entry) => (
          <FilterPill
            key={entry.id}
            label={entry.label}
            count={counts[entry.id]}
            active={filter === entry.id}
            onClick={() => onFilter(entry.id)}
          />
        ))}
      </div>
      <div className="flex gap-2 overflow-x-auto px-4 py-3" role="group" aria-label="Queue">
        {items.map((item) => {
          const on = item.id === selected?.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={on}
              aria-label={`${KIND_LABEL[item.kind]}: ${plainEventTitle(item.title)}`}
              onClick={() => onSelect(item.id)}
              className={cn(
                "flex h-11 min-w-16 flex-1 items-center justify-center gap-1.5 rounded-lg border text-xs tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                on
                  ? "border-input bg-surface-raised text-foreground"
                  : "border-border bg-card text-muted-foreground",
              )}
            >
              <ItemIcon item={item} className="size-4" />
              {queueAge(item.at, now)}
            </button>
          );
        })}
      </div>
      {selected && peek ? (
        <>
          <div className="relative min-h-0 flex-1 px-4">
            <div className="h-full overflow-y-auto rounded-xl border border-border bg-card p-4">
              <div className="mb-3 flex items-center gap-2">
                <KindChip kind={selected.kind} />
                {selected.threadTitle ? <ThreadPill title={selected.threadTitle} /> : null}
                <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                  {queueAge(selected.at, now)}
                </span>
              </div>
              <h2 className="mb-1 text-base font-semibold leading-snug">{peek.title}</h2>
              {peek.meta.length > 0 ? (
                <p className="mb-4 text-xs text-muted-foreground">{peek.meta.join(" · ")}</p>
              ) : null}
              <PeekBody item={selected} peek={peek} now={now} header={false} />
            </div>
            {items.length > 1 ? (
              <span
                aria-hidden
                className="absolute inset-x-7 -bottom-2 h-2 rounded-b-xl border border-t-0 border-border bg-surface-raised"
              />
            ) : null}
          </div>
          <div className="mt-2">
            <PeekActions item={selected} peek={peek} onSkip={onSkip} phone />
          </div>
        </>
      ) : (
        <p className="m-auto px-6 text-sm text-muted-foreground">Nothing in this filter.</p>
      )}
    </div>
  );
}
