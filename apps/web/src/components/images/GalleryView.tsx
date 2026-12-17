import {
  ArrowLeftIcon,
  CheckIcon,
  ClipboardCopyIcon,
  Columns2Icon,
  ImageIcon,
  LockIcon,
  MoreHorizontalIcon,
  RefreshCwIcon,
  RotateCcwIcon,
  StarIcon,
  Trash2Icon,
  ZoomInIcon,
  ZoomOutIcon,
} from "lucide-react";
import { useRef, useState } from "react";

import { useMediaQuery } from "../../hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Dialog, DialogPopup, DialogTitle } from "../ui/dialog";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Sheet, SheetPopup, SheetTitle } from "../ui/sheet";
import { toastManager } from "../ui/toast";
import { HelpText } from "./catalogBadges";
import {
  filterLibrary,
  groupByDay,
  librarySources,
  MAX_COMPARE,
  toggleCompare,
  type LibraryFilter,
  type LibrarySort,
} from "./catalog.logic";
import { scheduleDelete, UNDO_DELETE_MS } from "./deleteUndo";
import { ElapsedText } from "./ElapsedText";
import { ImageChip } from "./ImageChip";
import { ImageSearch } from "./ImageSearch";
import { ImageTile } from "./ImageTile";
import { canRetry, formatSeconds } from "./images.logic";
import type { GalleryItem } from "./imageTypes";

/** Pictures shown before "Show more". Pictures are full size files, so the first screen stays small. */
const TILES_PER_PAGE = 48;

export interface GalleryActions {
  readonly imageUrl: (item: GalleryItem) => string | null;
  readonly onKeep: (item: GalleryItem, kept: boolean) => void;
  readonly onRetry: (item: GalleryItem) => void;
  /** Asks the page to delete a picture, which shows its own confirm step. Missing when the server cannot delete. */
  readonly onRemove?: ((item: GalleryItem) => void) | undefined;
  /** Deletes a picture at once. When set, the Library shows an Undo toast instead of a confirm step. */
  readonly onDelete?: ((item: GalleryItem) => unknown) | undefined;
  readonly onReuse: (item: GalleryItem) => void;
  readonly onLockSeed: (item: GalleryItem) => void;
}

const SOURCE_CHIPS: ReadonlyArray<{ id: LibraryFilter; label: string }> = [
  { id: "local", label: "This PC" },
  { id: "openrouter", label: "OpenRouter" },
  { id: "gemini", label: "Gemini" },
];

const SORTS: ReadonlyArray<{ id: LibrarySort; label: string }> = [
  { id: "newest", label: "Newest" },
  { id: "oldest", label: "Oldest" },
];

function sourceLabel(item: GalleryItem): string {
  return librarySources(item.modelId).includes("local") ? "This PC" : "OpenRouter";
}

function madeText(item: GalleryItem): string {
  const date = new Date(item.createdAt);
  const midnight = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((midnight(new Date()) - midnight(date)) / 86_400_000);
  const time = date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const day =
    days === 0
      ? "Today"
      : days === 1
        ? "Yesterday"
        : date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${day}, ${time}${item.seconds !== null ? ` · ${formatSeconds(item.seconds)}` : ""}`;
}

export function GalleryView(
  props: GalleryActions & {
    readonly items: ReadonlyArray<GalleryItem>;
    /** Shows the empty state's button. Missing: the button is hidden. */
    readonly onMake?: (() => void) | undefined;
  },
) {
  const wide = useMediaQuery({ min: 728 });
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<ReadonlySet<LibraryFilter>>(new Set());
  const [sort, setSort] = useState<LibrarySort>("newest");
  const [shownCount, setShownCount] = useState(TILES_PER_PAGE);
  const [compareIds, setCompareIds] = useState<ReadonlyArray<string>>([]);
  const [comparing, setComparing] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const [now] = useState(Date.now);

  const visible = props.items.filter((item) => !hidden.has(item.id));
  const filtered = filterLibrary(visible, query, filters);
  const groups = groupByDay(filtered, now, sort);
  const byId = new Map(props.items.map((item) => [item.id, item]));
  const compareItems = compareIds.flatMap((id) => {
    const item = byId.get(id);
    return item && item.status === "done" ? [item] : [];
  });
  const firstDone = groups.flatMap((group) => group.items).find((item) => item.status === "done");
  const picked = detailId ? (byId.get(detailId) ?? null) : null;
  const detail = picked && !hidden.has(picked.id) ? picked : wide ? (firstDone ?? null) : null;
  const sourcesPresent = new Set(props.items.flatMap((item) => librarySources(item.modelId)));

  const toggleFilter = (id: LibraryFilter, on: boolean) => {
    const next = new Set(filters);
    if (on) next.add(id);
    else next.delete(id);
    setFilters(next);
    setShownCount(TILES_PER_PAGE);
  };
  const toggleCompareItem = (item: GalleryItem) =>
    setCompareIds((current) => toggleCompare(current, item.id));

  const deleteWithUndo = (item: GalleryItem) => {
    const { onDelete, onRemove } = props;
    if (!onDelete) {
      onRemove?.(item);
      return;
    }
    const hide = (on: boolean) =>
      setHidden((current) => {
        const next = new Set(current);
        if (on) next.add(item.id);
        else next.delete(item.id);
        return next;
      });
    hide(true);
    setDetailId(null);
    // The server has no restore, so the file stays until the toast ends.
    const job = scheduleDelete(() => {
      // shortcut: unhide after 3 s so a failed delete shows the picture again, move it when the push lands.
      void Promise.resolve(onDelete(item)).finally(() => setTimeout(() => hide(false), 3000));
    }, UNDO_DELETE_MS);
    const toastId = toastManager.add({
      type: "info",
      title: "Image deleted",
      timeout: UNDO_DELETE_MS,
      actionProps: {
        children: "Undo",
        onClick: () => {
          job.cancel();
          hide(false);
          toastManager.close(toastId);
        },
      },
    });
  };

  if (props.items.length === 0) {
    return (
      <div className="flex min-h-80 flex-col items-center justify-center gap-2.5 rounded-xl border p-6 text-center">
        <ImageIcon className="size-7 text-muted-foreground" aria-hidden />
        <p className="text-sm font-semibold">Your Library is empty</p>
        <p className="max-w-xs text-sm text-muted-foreground">
          Every image you make or edit lands here with its prompt and settings.
        </p>
        {props.onMake ? (
          <Button size="sm" onClick={props.onMake}>
            Make an image
          </Button>
        ) : null}
      </div>
    );
  }

  const shownGroups = groups.flatMap((group, index) => {
    const before = groups.slice(0, index).reduce((sum, entry) => sum + entry.items.length, 0);
    const items = group.items.slice(0, Math.max(0, shownCount - before));
    return items.length > 0 ? [{ ...group, items, total: group.items.length }] : [];
  });
  const shownTotal = shownGroups.reduce((sum, group) => sum + group.items.length, 0);

  const detailProps = detail
    ? {
        item: detail,
        url: props.imageUrl(detail),
        actions: props,
        comparing: compareIds.includes(detail.id),
        onToggleCompare: () => toggleCompareItem(detail),
        onDelete: props.onDelete || props.onRemove ? () => deleteWithUndo(detail) : undefined,
      }
    : null;

  return (
    <div className="flex min-w-0 items-start gap-5">
      <div className="@container flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-center gap-2">
          <ImageSearch
            label="Search prompts"
            value={query}
            onChange={(value) => {
              setQuery(value);
              setShownCount(TILES_PER_PAGE);
            }}
          />
          <Select value={sort} onValueChange={(value) => value && setSort(value as LibrarySort)}>
            <SelectTrigger aria-label="Sort" className="ms-auto w-32">
              <SelectValue>{SORTS.find((entry) => entry.id === sort)?.label}</SelectValue>
            </SelectTrigger>
            <SelectPopup alignItemWithTrigger={false}>
              {SORTS.map((entry) => (
                <SelectItem key={entry.id} value={entry.id}>
                  {entry.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filters">
          <ImageChip
            pressed={filters.size === 0}
            onPressedChange={() => {
              setFilters(new Set());
              setShownCount(TILES_PER_PAGE);
            }}
          >
            All
          </ImageChip>
          <ImageChip
            pressed={filters.has("kept")}
            onPressedChange={(on) => toggleFilter("kept", on)}
          >
            Favorites
          </ImageChip>
          {SOURCE_CHIPS.filter((chip) => sourcesPresent.has(chip.id as never)).map((chip) => (
            <ImageChip
              key={chip.id}
              pressed={filters.has(chip.id)}
              onPressedChange={(on) => toggleFilter(chip.id, on)}
            >
              {chip.label}
            </ImageChip>
          ))}
        </div>

        {shownGroups.length === 0 ? (
          <div className="flex min-h-64 flex-col items-center justify-center gap-2.5 text-center">
            <p className="text-sm font-semibold">
              {query.trim() ? `No images match "${query.trim()}"` : "No images match these filters"}
            </p>
            <p className="text-sm text-muted-foreground">
              Search reads prompts. Try another word or clear the filters.
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setQuery("");
                setFilters(new Set());
              }}
            >
              Clear search
            </Button>
          </div>
        ) : (
          shownGroups.map((group) => (
            <section key={group.key} aria-label={group.label} className="flex flex-col gap-2">
              <h3 className="mt-1 flex gap-1.5 text-xs font-medium text-muted-foreground">
                <span className="text-foreground">{group.label}</span>
                <span className="tabular-nums">{group.total}</span>
              </h3>
              <div className="grid grid-cols-3 gap-2 @lg:grid-cols-4 @4xl:grid-cols-5 @6xl:grid-cols-6">
                {group.items.map((item) => (
                  <LibraryTile
                    key={item.id}
                    item={item}
                    url={props.imageUrl(item)}
                    selected={detail?.id === item.id}
                    chosen={compareIds.includes(item.id)}
                    onOpen={setDetailId}
                    onRetry={props.onRetry}
                  />
                ))}
              </div>
            </section>
          ))
        )}
        {filtered.length > shownTotal ? (
          <Button
            variant="outline"
            className="self-center"
            onClick={() => setShownCount((value) => value + TILES_PER_PAGE)}
          >
            Show more ({filtered.length - shownTotal})
          </Button>
        ) : null}

        {compareIds.length > 0 ? (
          <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 rounded-xl border bg-popover/95 p-3 shadow-lg/5 backdrop-blur">
            <span className="flex-1 text-sm">
              <strong className="tabular-nums">{compareItems.length}</strong> of {MAX_COMPARE}{" "}
              chosen to compare
            </span>
            <Button variant="outline" size="sm" onClick={() => setCompareIds([])}>
              Clear
            </Button>
            <Button size="sm" disabled={compareItems.length < 2} onClick={() => setComparing(true)}>
              <Columns2Icon />
              Compare
            </Button>
          </div>
        ) : null}
      </div>

      {wide && detailProps ? (
        <aside
          aria-label="Picture and recipe"
          className="sticky top-0 flex w-85 shrink-0 flex-col gap-3.5 border-s ps-5"
        >
          <DetailPanel {...detailProps} />
        </aside>
      ) : null}

      {comparing ? (
        <CompareDialog
          items={compareItems}
          imageUrl={props.imageUrl}
          onClose={() => setComparing(false)}
        />
      ) : null}
      {!wide ? (
        <Sheet
          open={picked !== null && detailProps !== null}
          onOpenChange={(open) => !open && setDetailId(null)}
        >
          <SheetPopup side="right" showCloseButton={false} className="w-full max-w-none">
            {detailProps ? (
              <PhoneDetail {...detailProps} onClose={() => setDetailId(null)} />
            ) : null}
          </SheetPopup>
        </Sheet>
      ) : null}
    </div>
  );
}

function LibraryTile(props: {
  readonly item: GalleryItem;
  readonly url: string | null;
  readonly selected: boolean;
  readonly chosen: boolean;
  readonly onOpen: (id: string) => void;
  readonly onRetry: (item: GalleryItem) => void;
}) {
  const { item } = props;
  if (item.status !== "done") {
    const state =
      item.status === "waiting" ? "queued" : item.status === "running" ? "running" : "error";
    return (
      <ImageTile
        src={null}
        state={state}
        status={
          item.status === "waiting" ? (
            "Waiting"
          ) : item.status === "running" ? (
            <span className="tabular-nums">
              Running
              {item.startedAt !== null ? (
                <>
                  {" · "}
                  <ElapsedText startedAt={item.startedAt} clockSkew={0} />
                </>
              ) : null}
            </span>
          ) : (
            <div className="flex flex-col items-center">
              {item.status === "cancelled" ? "Stopped" : "Failed"}
              {item.error ? (
                <span className="mt-0.5 line-clamp-3 font-normal">{item.error}</span>
              ) : null}
              {canRetry(item) ? (
                <Button
                  size="compact"
                  variant="outline"
                  className="mt-2 pointer-coarse:min-h-10"
                  onClick={() => props.onRetry(item)}
                >
                  <RefreshCwIcon />
                  Try again
                </Button>
              ) : null}
            </div>
          )
        }
      />
    );
  }
  return (
    <ImageTile
      src={props.url}
      state="bare"
      selected={props.selected || props.chosen}
      label={`Open picture, ${item.modelLabel}, seed ${String(item.seed)}`}
      onOpen={() => props.onOpen(item.id)}
      actions={
        <>
          {item.kept ? (
            <span className="flex size-6 items-center justify-center rounded-md bg-background/90 text-foreground">
              <StarIcon className="size-3.5" aria-label="Favorite" />
            </span>
          ) : null}
          {props.chosen ? (
            <span className="flex size-6 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <CheckIcon className="size-3.5" aria-label="Chosen to compare" />
            </span>
          ) : null}
        </>
      }
    />
  );
}

interface DetailProps {
  readonly item: GalleryItem;
  readonly url: string | null;
  readonly actions: GalleryActions;
  readonly comparing: boolean;
  readonly onToggleCompare: () => void;
  readonly onDelete: (() => void) | undefined;
}

function ItemMenu(props: DetailProps) {
  const { item, actions } = props;
  return (
    <Menu>
      <MenuTrigger render={<Button size="icon" variant="outline" aria-label="More actions" />}>
        <MoreHorizontalIcon />
      </MenuTrigger>
      <MenuPopup align="end" className="min-w-52">
        <MenuItem onClick={() => actions.onKeep(item, !item.kept)}>
          <StarIcon />
          {item.kept ? "Remove from favorites" : "Add to favorites"}
        </MenuItem>
        <MenuItem onClick={props.onToggleCompare}>
          <Columns2Icon />
          {props.comparing ? "Remove from compare" : "Add to compare"}
        </MenuItem>
        <MenuItem onClick={() => actions.onLockSeed(item)}>
          <LockIcon />
          Lock this seed
        </MenuItem>
        <MenuItem
          onClick={() => {
            void navigator.clipboard
              .writeText(recipeText(item))
              .then(() => toastManager.add({ type: "success", title: "Recipe copied" }))
              .catch(() => toastManager.add({ type: "error", title: "Could not copy" }));
          }}
        >
          <ClipboardCopyIcon />
          Copy recipe
        </MenuItem>
        {props.onDelete ? (
          <>
            <MenuSeparator />
            <MenuItem variant="destructive" onClick={props.onDelete}>
              <Trash2Icon />
              Delete
            </MenuItem>
          </>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

function Recipe(props: { readonly rows: ReadonlyArray<readonly [string, string, boolean?]> }) {
  return (
    <dl className="grid grid-cols-[4.75rem_1fr] gap-y-1.5 text-xs">
      {props.rows.map(([label, value, mono]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className={cn("min-w-0 break-words tabular-nums", mono && "font-mono")}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function DetailPanel(props: DetailProps) {
  const { item, actions } = props;
  const local = librarySources(item.modelId).includes("local");
  return (
    <>
      {props.url ? (
        <img
          src={props.url}
          alt={item.prompt}
          className="aspect-square w-full rounded-lg bg-muted object-cover"
        />
      ) : null}
      <p className="text-sm">{item.prompt}</p>
      <div className="flex gap-1.5">
        <Button size="sm" onClick={() => actions.onReuse(item)}>
          <RotateCcwIcon />
          Remix
        </Button>
        <ItemMenu {...props} />
      </div>
      <Recipe
        rows={[
          ["Model", item.modelLabel],
          ["Source", sourceLabel(item)],
          ["Seed", String(item.seed), true],
          ["Steps", `${String(item.steps)} · ${item.sampler}`],
          ["Size", `${String(item.width)} x ${String(item.height)}`],
          ...(local ? ([["Cost", "Free"]] as const) : []),
          ["Made", madeText(item)],
          ...(item.negativePrompt ? ([["Avoid", item.negativePrompt]] as const) : []),
        ]}
      />
    </>
  );
}

function PhoneDetail(props: DetailProps & { readonly onClose: () => void }) {
  const { item, actions } = props;
  return (
    <>
      <header className="flex h-13 shrink-0 items-center gap-1.5 ps-12 pe-2">
        <Button size="icon" variant="ghost" aria-label="Back to Library" onClick={props.onClose}>
          <ArrowLeftIcon />
        </Button>
        <SheetTitle>Library</SheetTitle>
        <span className="ms-auto">
          <ItemMenu {...props} />
        </span>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {props.url ? (
          <img
            src={props.url}
            alt={item.prompt}
            className="aspect-square w-full shrink-0 bg-muted object-cover"
          />
        ) : null}
        <div className="flex flex-col gap-3 px-4 py-3.5">
          <p className="text-sm">{item.prompt}</p>
          <Recipe
            rows={[
              ["Model", `${item.modelLabel} · ${sourceLabel(item)}`],
              ["Seed", String(item.seed), true],
              [
                "Settings",
                `${String(item.steps)} steps · ${item.sampler} · ${String(item.width)} x ${String(item.height)}`,
              ],
            ]}
          />
        </div>
      </div>
      <div className="flex gap-2 border-t px-4 pt-2.5 pb-5">
        <Button
          className="h-11 flex-1"
          onClick={() => {
            actions.onReuse(item);
            props.onClose();
          }}
        >
          <RotateCcwIcon />
          Remix
        </Button>
      </div>
    </>
  );
}

const ZOOMS = [1, 1.5, 2, 3, 4];

/** 2 to 4 pictures side by side. Zoom and scroll move all panes together. */
function CompareDialog(props: {
  readonly items: ReadonlyArray<GalleryItem>;
  readonly imageUrl: (item: GalleryItem) => string | null;
  readonly onClose: () => void;
}) {
  const [zoomIndex, setZoomIndex] = useState(0);
  const zoom = ZOOMS[zoomIndex] ?? 1;
  const panes = useRef<Array<HTMLDivElement | null>>([]);
  const syncing = useRef(false);
  const sync = (from: number) => {
    if (syncing.current) return;
    const source = panes.current[from];
    if (!source) return;
    syncing.current = true;
    const x = source.scrollLeft / Math.max(1, source.scrollWidth - source.clientWidth);
    const y = source.scrollTop / Math.max(1, source.scrollHeight - source.clientHeight);
    panes.current.forEach((pane, index) => {
      if (!pane || index === from) return;
      pane.scrollLeft = x * (pane.scrollWidth - pane.clientWidth);
      pane.scrollTop = y * (pane.scrollHeight - pane.clientHeight);
    });
    requestAnimationFrame(() => {
      syncing.current = false;
    });
  };
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogPopup className="h-[92dvh] w-[96vw] max-w-[96vw]">
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2 pe-10">
            <DialogTitle className="flex-1">Compare {props.items.length} pictures</DialogTitle>
            <Button
              size="icon"
              variant="outline"
              aria-label="Zoom out"
              disabled={zoomIndex === 0}
              onClick={() => setZoomIndex((value) => Math.max(0, value - 1))}
            >
              <ZoomOutIcon />
            </Button>
            <span className="w-12 text-center text-sm tabular-nums" aria-live="polite">
              {Math.round(zoom * 100)}%
            </span>
            <Button
              size="icon"
              variant="outline"
              aria-label="Zoom in"
              disabled={zoomIndex === ZOOMS.length - 1}
              onClick={() => setZoomIndex((value) => Math.min(ZOOMS.length - 1, value + 1))}
            >
              <ZoomInIcon />
            </Button>
          </div>
          <HelpText>
            Zoom and scroll move every picture together, so you see the same part.
          </HelpText>
          <div
            className={cn(
              "grid min-h-0 flex-1 gap-2",
              props.items.length === 2 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-2",
              props.items.length > 2 && "grid-rows-2 lg:grid-cols-4 lg:grid-rows-1",
            )}
          >
            {props.items.map((item, index) => (
              <figure key={item.id} className="flex min-h-0 min-w-0 flex-col gap-1">
                <div
                  ref={(node) => {
                    panes.current[index] = node;
                  }}
                  onScroll={() => sync(index)}
                  className="min-h-0 flex-1 overflow-auto rounded-lg bg-muted"
                >
                  <img
                    src={props.imageUrl(item) ?? ""}
                    alt={`${item.modelLabel}, seed ${String(item.seed)}`}
                    style={{ width: `${String(zoom * 100)}%` }}
                    className="block h-auto max-w-none"
                  />
                </div>
                <figcaption className="truncate text-xs tabular-nums">
                  <span className="font-medium">{item.modelLabel}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · Seed {item.seed}
                    {item.seconds !== null ? ` · ${formatSeconds(item.seconds)}` : ""}
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
}

function recipeText(item: GalleryItem): string {
  return JSON.stringify(
    {
      prompt: item.prompt,
      negativePrompt: item.negativePrompt,
      model: item.modelLabel,
      seed: item.seed,
      width: item.width,
      height: item.height,
      steps: item.steps,
      guidance: item.guidance,
      sampler: item.sampler,
      seconds: item.seconds,
    },
    null,
    2,
  );
}
