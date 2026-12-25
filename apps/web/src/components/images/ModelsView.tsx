import type { ImageCatalogModel, ImageHardwareFit } from "@t3tools/contracts";
import {
  CheckIcon,
  CpuIcon,
  DownloadIcon,
  ExternalLinkIcon,
  GaugeIcon,
  MoreHorizontalIcon,
} from "lucide-react";
import { useId, useState } from "react";

import { useUrlChoices } from "~/hooks/useUrlState";
import { cn } from "~/lib/utils";
import { ProgressBar } from "../commandCenter/charts";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Sheet, SheetDescription, SheetHeader, SheetPopup, SheetTitle } from "../ui/sheet";
import {
  FitBadge,
  HelpText,
  LicenceBadge,
  SolidBadge,
  StateBadge,
  Unverified,
} from "./catalogBadges";
import {
  estimateRunRange,
  filterCatalog,
  formatBytes,
  formatRange,
  groupCatalog,
  HEAVY_MODEL_BYTES,
  installCheck,
  modelTimeLabel,
  sortCatalog,
  type CatalogFilter,
  type CatalogSort,
} from "./catalog.logic";
import { ImageChip } from "./ImageChip";
import { ImageSearch } from "./ImageSearch";
import { formatSeconds, toggleModel } from "./images.logic";
import { ARENA_URL, BENCHMARK_PROMPTS, type GalleryItem } from "./imageTypes";

const FILTERS: ReadonlyArray<{ id: CatalogFilter; label: string }> = [
  { id: "installed", label: "Installed" },
  { id: "fits", label: "Fits my PC" },
  { id: "commercial", label: "Sale use OK" },
  { id: "fast", label: "Fast" },
];

const SORTS: ReadonlyArray<{ id: CatalogSort; label: string }> = [
  { id: "recommended", label: "Best for my PC" },
  { id: "fastest", label: "Fastest" },
  { id: "smallest", label: "Smallest" },
  { id: "name", label: "Name" },
];

const GB = 1024 ** 3;

/** Doop ModelRow columns: model, fit and licence, disk, action. */
const ROW_GRID = "lg:grid lg:grid-cols-[minmax(0,1fr)_280px_64px_180px] lg:items-center lg:gap-4";

export function ModelsView(props: {
  readonly catalog: ReadonlyArray<ImageCatalogModel>;
  readonly hardware: ImageHardwareFit;
  readonly items: ReadonlyArray<GalleryItem>;
  readonly selectedIds: ReadonlyArray<string>;
  readonly online: boolean;
  readonly onSelect: (ids: string[]) => void;
  readonly onInstall: (model: ImageCatalogModel) => void;
  readonly onBenchmark: (ids: ReadonlyArray<string>) => void;
  readonly onDone: () => void;
}) {
  const ids = useId();
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useUrlChoices(
    "models",
    FILTERS.map((filter) => filter.id),
  );
  const [sort, setSort] = useState<CatalogSort>("recommended");
  const [detailId, setDetailId] = useState<string | null>(null);
  const groups = groupCatalog(
    sortCatalog(filterCatalog(props.catalog, query, new Set(filters)), sort),
  );
  const detail = props.catalog.find((model) => model.id === detailId) ?? null;
  const benchModels = props.catalog.filter(
    (model) => model.state === "ready" && model.fit !== "too-big",
  );
  const benchRange = estimateRunRange(benchModels, BENCHMARK_PROMPTS.length);
  const { hardware } = props;
  const noGpu = hardware.vramBytes === 0 && !hardware.unifiedMemory;
  const memory = hardware.unifiedMemory
    ? `${formatBytes(hardware.ramBytes)} shared memory`
    : `${formatBytes(hardware.vramBytes)} graphics memory`;
  const toggleFilter = (id: CatalogFilter, on: boolean) =>
    setFilters(on ? [...filters, id] : filters.filter((value) => value !== id));

  return (
    <div className="flex flex-col gap-3">
      {noGpu ? (
        <div
          role="status"
          className="flex flex-col gap-1.5 rounded-lg border border-warning/40 bg-warning-surface p-3 text-sm"
        >
          <p className="font-semibold text-warning-foreground">No NVIDIA graphics card found</p>
          <p>Local models need one. Mac and AMD support come later. Cloud models work on any PC.</p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border bg-card px-4 py-3 text-sm">
          <CpuIcon className="size-4.5 text-muted-foreground" aria-hidden />
          <span>
            <b className="font-medium">{hardware.gpuName}</b>{" "}
            <span className="text-muted-foreground">· {memory}</span>
          </span>
          <span className="hidden text-muted-foreground sm:inline" aria-hidden>
            ·
          </span>
          <span className="tabular-nums">
            {formatBytes(hardware.freeDiskBytes)} free on the disk
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <ImageSearch label="Search models" value={query} onChange={setQuery} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filters">
          {FILTERS.map((filter) => (
            <ImageChip
              key={filter.id}
              pressed={filters.includes(filter.id)}
              onPressedChange={(on) => toggleFilter(filter.id, on)}
            >
              {filter.label}
            </ImageChip>
          ))}
        </div>
        <Select value={sort} onValueChange={(value) => value && setSort(value as CatalogSort)}>
          <SelectTrigger aria-label="Sort" className="w-44 sm:ms-auto">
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

      {groups.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          No model matches. Remove a filter or change the search.
        </p>
      ) : (
        groups.map((group, index) => (
          <section key={group.id} aria-label={groupTitle(group.id, hardware)}>
            <h3 className="flex items-baseline gap-2 px-4 pt-4.5 pb-2 text-sm leading-none font-semibold">
              {groupTitle(group.id, hardware)}
              <span className="text-xs font-normal text-muted-foreground">
                {group.models.length} {group.models.length === 1 ? "model" : "models"}
              </span>
            </h3>
            {index === 0 ? (
              <div
                className={cn(
                  ROW_GRID,
                  "hidden border-b px-4 pb-1.5 text-2xs leading-none font-medium text-muted-foreground",
                )}
                aria-hidden
              >
                <span>Model</span>
                <span>Fit and licence</span>
                <span className="text-end">Disk</span>
                <span />
              </div>
            ) : null}
            <ul aria-label={groupTitle(group.id, hardware)}>
              {group.models.map((model) => (
                <ModelRow
                  key={model.id}
                  model={model}
                  freeDiskBytes={hardware.freeDiskBytes}
                  selected={props.selectedIds.includes(model.id)}
                  onToggle={() => props.onSelect(toggleModel(props.selectedIds, model.id))}
                  onInstall={() => props.onInstall(model)}
                  onDetails={() => setDetailId(model.id)}
                />
              ))}
            </ul>
          </section>
        ))
      )}
      <HelpText className="px-4">
        Times marked "on your PC" come from pictures you made. "Estimate" means no picture ran yet.
        Models marked "Not tested" are candidates: Leonidas did not test them yet.
      </HelpText>

      {/* Benchmarks */}
      <section aria-labelledby={`${ids}-bench`} className="mx-4 flex flex-col gap-2 border-t pt-4">
        <h2 id={`${ids}-bench`} className="flex items-center gap-2 text-sm font-semibold">
          <GaugeIcon className="size-4 text-muted-foreground" aria-hidden />
          Compare models on your PC
        </h2>
        <p className="text-xs text-muted-foreground">
          Make the same {BENCHMARK_PROMPTS.length} test prompts with each ready model. They test
          text, faces, hands, a busy scene, a style and a product photo. You then see the answers
          side by side in the Library.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            variant="outline"
            disabled={!props.online || benchModels.length === 0}
            onClick={() => props.onBenchmark(benchModels.map((model) => model.id))}
          >
            Run benchmark prompts
          </Button>
          <span className="text-xs text-muted-foreground">
            {benchModels.length === 0
              ? "No ready model fits your PC."
              : `${String(benchModels.length * BENCHMARK_PROMPTS.length)} images, ${formatRange(benchRange)}.`}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          Public quality rankings:{" "}
          <a
            href={ARENA_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 underline underline-offset-2"
          >
            image arena
            <ExternalLinkIcon className="size-3" aria-hidden />
          </a>
          . Leonidas did not check these rankings. Sources do not agree.
        </p>
      </section>

      {props.selectedIds.length > 0 ? (
        <div className="sticky bottom-0 z-10 flex items-center gap-3 rounded-xl border bg-popover/95 p-3 shadow-lg/5 backdrop-blur">
          <span className="flex-1 text-sm">
            <strong className="tabular-nums">{props.selectedIds.length}</strong> models chosen for
            Create
          </span>
          <Button size="sm" onClick={props.onDone}>
            Go to Create
          </Button>
        </div>
      ) : null}

      <ModelDetailSheet
        model={detail}
        items={props.items}
        freeDiskBytes={hardware.freeDiskBytes}
        onInstall={props.onInstall}
        onClose={() => setDetailId(null)}
      />
    </div>
  );
}

function groupTitle(id: "picked" | "heavy" | "cloud", hardware: ImageHardwareFit): string {
  if (id === "heavy") return "Heavy";
  if (id === "cloud") return "Cloud";
  return hardware.vramBytes > 0
    ? `Picked for ${String(Math.round(hardware.vramBytes / GB))} GB`
    : "Models";
}

function ModelRow(props: {
  readonly model: ImageCatalogModel;
  readonly freeDiskBytes: number;
  readonly selected: boolean;
  readonly onToggle: () => void;
  readonly onInstall: () => void;
  readonly onDetails: () => void;
}) {
  const { model } = props;
  const install = installCheck(model, props.freeDiskBytes);
  const local = !model.cloud;
  const needsInstall = local && (model.state === "not-installed" || model.state === "broken");
  const facts = [
    model.family,
    model.cloud
      ? "Runs in the cloud"
      : needsInstall && !install.ok
        ? install.text
        : modelTimeLabel(model),
  ].join(" · ");
  return (
    <li
      className={cn(
        ROW_GRID,
        "flex min-h-14 flex-col gap-2 border-b px-4 py-2 text-sm lg:gap-y-0",
        props.selected && "bg-accent/30",
      )}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium">{model.label}</span>
        <span className="truncate text-xs text-muted-foreground">{facts}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {model.state === "broken" ? <SolidBadge tone="error">Install failed</SolidBadge> : null}
        {model.sizeBytes > HEAVY_MODEL_BYTES && !model.cloud ? (
          <SolidBadge tone="kind">Heavy</SolidBadge>
        ) : null}
        <FitBadge model={model} />
        <LicenceBadge model={model} />
        {model.candidate ? <SolidBadge tone="outline">Not tested</SolidBadge> : null}
      </div>
      <div className="flex items-center justify-between gap-3 lg:contents">
        <span className="font-mono text-xs text-muted-foreground tabular-nums lg:text-end">
          {local ? formatBytes(model.sizeBytes) : ""}
        </span>
        <div className="flex items-center justify-end gap-2">
          {model.state === "installing" ? (
            <div className="flex w-full min-w-32 flex-col gap-1.5">
              <span className="text-xs tabular-nums">
                {formatBytes((model.installProgress ?? 0) * model.sizeBytes)} of{" "}
                {formatBytes(model.sizeBytes)}
              </span>
              <ProgressBar
                percent={Math.round((model.installProgress ?? 0) * 100)}
                label={`Install progress, ${model.label}`}
              />
            </div>
          ) : needsInstall ? (
            <Button
              size="sm"
              variant="outline"
              disabled={!install.ok}
              title={install.text}
              onClick={props.onInstall}
            >
              {model.state === "broken" ? "Repair" : "Install"}
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">
              {model.cloud ? (model.state === "ready" ? "Ready" : "Needs a key") : "Installed"}
            </span>
          )}
          <Menu>
            <MenuTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`More actions: ${model.label}`}
                />
              }
            >
              <MoreHorizontalIcon />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={props.onToggle}>
                {props.selected ? <CheckIcon /> : null}
                {props.selected ? "Chosen for Create" : "Use in Create"}
              </MenuItem>
              <MenuItem onClick={props.onDetails}>View details</MenuItem>
              {model.state === "ready" && local ? (
                <MenuItem onClick={props.onInstall}>Verify files</MenuItem>
              ) : null}
            </MenuPopup>
          </Menu>
        </div>
      </div>
    </li>
  );
}

function DetailRow(props: { readonly label: string; readonly children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-2 py-1.5 text-sm">
      <dt className="text-muted-foreground">{props.label}</dt>
      <dd className="min-w-0">{props.children}</dd>
    </div>
  );
}

function ModelDetailSheet(props: {
  readonly model: ImageCatalogModel | null;
  readonly items: ReadonlyArray<GalleryItem>;
  readonly freeDiskBytes: number;
  readonly onInstall: (model: ImageCatalogModel) => void;
  readonly onClose: () => void;
}) {
  const { model } = props;
  const runs = model
    ? props.items.filter(
        (item) => item.modelId === model.id && item.status === "done" && item.seconds !== null,
      )
    : [];
  const average =
    runs.length > 0 ? runs.reduce((sum, item) => sum + (item.seconds ?? 0), 0) / runs.length : null;
  const install = model ? installCheck(model, props.freeDiskBytes) : null;
  return (
    <Sheet open={model !== null} onOpenChange={(open) => !open && props.onClose()}>
      <SheetPopup side="right" className="max-w-lg">
        {model ? (
          <>
            <SheetHeader>
              <SheetTitle>{model.label}</SheetTitle>
              <SheetDescription>
                {model.family}. {model.fitReason}
              </SheetDescription>
            </SheetHeader>
            <div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-6 pb-6">
              <div className="flex flex-wrap gap-2">
                <StateBadge model={model} />
                <FitBadge model={model} />
                <LicenceBadge model={model} />
              </div>
              {install &&
              !model.cloud &&
              (model.state === "not-installed" || model.state === "broken") ? (
                <div className="flex flex-col gap-1.5">
                  <Button
                    className="self-start"
                    disabled={!install.ok}
                    onClick={() => props.onInstall(model)}
                  >
                    <DownloadIcon />
                    Install
                  </Button>
                  <HelpText>{install.text}</HelpText>
                </div>
              ) : null}
              {model.state === "ready" ? (
                <Button
                  className="self-start"
                  variant="outline"
                  onClick={() => props.onInstall(model)}
                >
                  Verify files
                </Button>
              ) : null}
              <section>
                <h3 className="mb-1 text-sm font-semibold">Speed</h3>
                <dl>
                  <DetailRow label="One picture">{modelTimeLabel(model)}</DetailRow>
                  <DetailRow label="Load time">about {formatSeconds(model.loadSeconds)}</DetailRow>
                  <DetailRow label="Past runs here">
                    {runs.length === 0
                      ? "None yet"
                      : `${String(runs.length)} pictures, average ${formatSeconds(Math.round(average ?? 0))}`}
                  </DetailRow>
                </dl>
              </section>
              <section>
                <h3 className="mb-1 text-sm font-semibold">Default settings</h3>
                <dl className="tabular-nums">
                  <DetailRow label="Steps">
                    {model.defaults.steps} (allowed {model.ranges.steps.min} to{" "}
                    {model.ranges.steps.max})
                  </DetailRow>
                  <DetailRow label="Guidance">
                    {model.defaults.guidance} (allowed {model.ranges.guidance.min} to{" "}
                    {model.ranges.guidance.max})
                  </DetailRow>
                  <DetailRow label="Sampler">{model.defaults.sampler}</DetailRow>
                  <DetailRow label="Size">
                    {model.defaults.width} × {model.defaults.height} pixels
                  </DetailRow>
                </dl>
              </section>
              <section>
                <h3 className="mb-1 text-sm font-semibold">Files</h3>
                <ul className="flex flex-col gap-1 text-sm">
                  {model.files.map((file) => (
                    <li key={file.name} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate font-mono text-xs">{file.name}</span>
                      <span className="shrink-0 tabular-nums text-muted-foreground">
                        {formatBytes(file.sizeBytes)}
                      </span>
                    </li>
                  ))}
                </ul>
                <HelpText className="mt-1">
                  File names are sample data until the server sends them.
                </HelpText>
              </section>
              <section>
                <h3 className="mb-1 text-sm font-semibold">Licence</h3>
                <dl>
                  <DetailRow label="Licence">{model.licenceName}</DetailRow>
                  <DetailRow label="Checked on">
                    {model.licenceVerifiedOn ?? <Unverified />}
                  </DetailRow>
                  <DetailRow label="Source">
                    {(model.licenceUrl ?? model.sourceUrl) ? (
                      <a
                        href={model.licenceUrl ?? model.sourceUrl ?? ""}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 break-all underline underline-offset-2"
                      >
                        Model page
                        <ExternalLinkIcon className="size-3 shrink-0" aria-hidden />
                      </a>
                    ) : (
                      "No link yet"
                    )}
                  </DetailRow>
                </dl>
                <HelpText className="mt-1">
                  Read the licence on the official model page before you sell pictures.
                </HelpText>
              </section>
            </div>
          </>
        ) : null}
      </SheetPopup>
    </Sheet>
  );
}
