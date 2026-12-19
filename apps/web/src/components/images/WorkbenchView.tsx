import { DownloadIcon, PenLineIcon, RotateCcwIcon, StarIcon } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { exportImage, type ImageExportFormat } from "./imageExport";
import { toastManager } from "../ui/toast";
import { ImagesSetup } from "./ImagesSetup";
import { EditInspector } from "./EditInspector";
import { EditToolStrip, type EditTool } from "./EditToolStrip";
import type { ExpandSide } from "./EditInspector";
import type { CreateMemory } from "./useCreateMemory";
import type { ImagesApi, GenerateRequest } from "./useImagesCatalog";
import { ImageMaskCanvas } from "./ImageMaskCanvas";
import { randomSeed } from "./catalog.logic";

/** Keep generation controls, the selected picture, and recent versions visible together. */
export function WorkbenchView({
  api,
  onChange,
  focusItemId,
  notices,
}: {
  readonly api: ImagesApi;
  readonly onChange: (patch: Partial<CreateMemory>) => void;
  /** A picture to select when the tab opens, from the Create results. Read once per visit. */
  readonly focusItemId?: string | null;
  /** The project picker, setup card and queue bar from the page. */
  readonly notices?: ReactNode;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(focusItemId ?? null);
  const [pendingJobId, setPendingJobId] = useState<string | null>(null);
  const [tool, setTool] = useState<EditTool>("brush");
  const [brushSize, setBrushSize] = useState(52);
  const [erase, setErase] = useState(false);
  const [clears, setClears] = useState(0);
  const [mask, setMask] = useState<{ readonly itemId: string; readonly png: string } | null>(null);
  const [maskBusy, setMaskBusy] = useState(false);
  const [editMode, setEditMode] = useState<"edit" | "variation">("edit");
  const [focusKey, setFocusKey] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportFormat, setExportFormat] = useState<ImageExportFormat>("png");
  const [editPrompt, setEditPrompt] = useState("");
  const [expandSides, setExpandSides] = useState<ReadonlySet<ExpandSide>>(
    new Set<ExpandSide>(["left", "right"]),
  );
  const [expandAmount, setExpandAmount] = useState(256);
  const [importing, setImporting] = useState(false);
  const importController = useRef<AbortController | null>(null);
  useEffect(() => () => importController.current?.abort(), []);
  const versions = api.items.filter((item) => item.status === "done").slice(0, 20);
  const selected =
    versions.find((item) => item.jobId === pendingJobId) ??
    versions.find((item) => item.id === selectedId) ??
    versions[0];
  const selectedUrl = selected ? api.imageUrl(selected) : null;
  const generationWidth = Math.min(
    2048,
    Math.max(256, Math.round((selected?.width ?? 1024) / 64) * 64),
  );
  const generationHeight = Math.min(
    2048,
    Math.max(256, Math.round((selected?.height ?? 1024) / 64) * 64),
  );
  const running = api.items.find((item) => item.status === "running");
  const failed = api.items
    .slice(0, 5)
    .filter((item) => item.status === "error" || item.status === "cancelled")
    .slice(0, 2);
  const selectImage = (itemId: string) => {
    setSelectedId(itemId);
    setPendingJobId(null);
    setMask(null);
    setMaskBusy(false);
  };
  const generate = async (request: GenerateRequest) => {
    const result = await api.generate(request);
    if (
      result &&
      typeof result === "object" &&
      "jobId" in result &&
      typeof result.jobId === "string"
    ) {
      setPendingJobId(result.jobId);
      setMask(null);
      setMaskBusy(false);
    }
    return result;
  };
  const brushReason = !selected
    ? "Pick an image first"
    : selected.width > 2048 || selected.height > 2048
      ? "This picture is too large to paint on"
      : null;
  const activeTool: EditTool = tool === "brush" && brushReason ? "instruct" : tool;
  const masking = activeTool === "brush";
  const fluxModel = api.catalog.find((model) => model.id === "flux2klein");
  const fluxReady = fluxModel?.state === "ready";
  const modelReady = activeTool === "upscale" || fluxReady;
  const expandBy = (side: ExpandSide) => (expandSides.has(side) ? expandAmount : 0);
  const expandPixels = {
    left: expandBy("left"),
    top: expandBy("top"),
    right: expandBy("right"),
    bottom: expandBy("bottom"),
  };
  const expandedWidth = (selected?.width ?? 0) + expandPixels.left + expandPixels.right;
  const expandedHeight = (selected?.height ?? 0) + expandPixels.top + expandPixels.bottom;
  const expandFits = expandSides.size > 0 && expandedWidth <= 2048 && expandedHeight <= 2048;
  const maskPending = masking && mask?.itemId !== selected?.id;
  const tooLarge = !selected || selected.width > 2048 || selected.height > 2048;
  const canApply =
    !running &&
    !!selected &&
    (activeTool === "upscale"
      ? !tooLarge
      : activeTool === "expand"
        ? expandFits && !!editPrompt.trim() && fluxReady
        : !!editPrompt.trim() && !maskBusy && !maskPending && fluxReady);
  const pickTool = (next: EditTool) => {
    setTool(next);
    setMask(null);
    setMaskBusy(false);
    if (next === "instruct") setFocusKey((key) => key + 1);
  };
  const apply = (event: FormEvent) => {
    event.preventDefault();
    if (!selected || !canApply) return;
    const base = {
      referenceItemId: selected.id,
      width: generationWidth,
      height: generationHeight,
      count: 1,
      steps: null,
      guidance: null,
      sampler: null,
      negativePrompt: "",
    };
    void generate(
      activeTool === "upscale"
        ? { ...base, prompt: "Enlarge the image 2x", modelIds: ["upscale"], seed: selected.seed }
        : activeTool === "expand"
          ? {
              ...base,
              prompt: editPrompt.trim(),
              modelIds: ["flux2klein"],
              seed: selected.seed,
              expand: expandPixels,
            }
          : {
              ...base,
              prompt: editPrompt.trim(),
              modelIds: ["flux2klein"],
              seed:
                activeTool === "instruct" && editMode === "variation"
                  ? randomSeed()
                  : selected.seed,
              ...(masking && mask?.itemId === selected.id ? { maskPng: mask.png } : {}),
            },
    );
  };
  const exportSelected = async () => {
    if (!selectedUrl) return;
    setExporting(true);
    try {
      await exportImage(selectedUrl, exportFormat);
    } catch (error) {
      toastManager.add({
        type: "error",
        title: "Could not export the picture",
        description: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setExporting(false);
    }
  };
  const previous = selected
    ? versions[versions.findIndex((item) => item.id === selected.id) + 1]
    : undefined;
  const importLabel = (className: string, text: string) =>
    api.importReference ? (
      <label
        className={`inline-flex cursor-pointer items-center rounded-lg border font-medium focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring ${className}`}
      >
        {importing ? "Importing" : text}
        <input
          type="file"
          accept="image/png"
          className="sr-only"
          aria-label="Import a PNG reference"
          disabled={importing}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file || importing) return;
            const controller = new AbortController();
            importController.current = controller;
            setImporting(true);
            void api
              .importReference?.(file, controller.signal)
              .then((itemId) => {
                if (itemId && !controller.signal.aborted) selectImage(itemId);
              })
              .finally(() => {
                if (importController.current === controller) importController.current = null;
                if (!controller.signal.aborted) setImporting(false);
              });
          }}
        />
      </label>
    ) : null;
  return (
    <div className="flex min-h-full flex-1 flex-col min-[728px]:flex-row">
      <EditToolStrip tool={activeTool} onSelect={pickTool} brushReason={brushReason} />
      <section
        aria-label="Selected image"
        className="relative flex min-w-0 flex-1 flex-col items-center justify-center gap-4 bg-muted p-4"
      >
        <div className="w-full empty:hidden">{notices}</div>
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          {importLabel("min-h-8 px-2.5 text-xs", "Import PNG")}
          <Button
            variant="ghost"
            size="sm"
            disabled={!previous}
            onClick={() => previous && selectImage(previous.id)}
          >
            <RotateCcwIcon />
            Undo
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={!selected}
            onClick={() => selected && void api.keep(selected, !selected.kept)}
          >
            <StarIcon />
            {selected?.kept ? "Kept" : "Keep"}
          </Button>
          <Select
            value={exportFormat}
            onValueChange={(value) => value && setExportFormat(value)}
            disabled={!selectedUrl || exporting}
          >
            <SelectTrigger aria-label="Export format" className="w-36" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="png">PNG image</SelectItem>
              <SelectItem value="ico">Windows icon</SelectItem>
              <SelectItem value="icns">Mac icon</SelectItem>
              <SelectItem value="icon-set">PNG icon set</SelectItem>
            </SelectPopup>
          </Select>
          <Button
            variant="outline"
            size="sm"
            disabled={!selectedUrl || exporting}
            onClick={() => void exportSelected()}
          >
            <DownloadIcon />
            {exporting ? "Exporting" : "Save copy"}
          </Button>
        </div>
        {failed.map((item) => (
          <div
            key={item.id}
            role={item.status === "error" ? "alert" : "status"}
            className="flex w-full max-w-md flex-col gap-1.5 rounded-lg border border-error/40 bg-error-surface p-3 text-sm"
          >
            <span className="wrap-anywhere">{item.error ?? "Stopped"}</span>
            <Button
              size="sm"
              variant="outline"
              className="self-start"
              onClick={() => {
                setPendingJobId(item.jobId);
                void api.retry(item);
              }}
            >
              Retry
            </Button>
          </div>
        ))}
        {api.setup && api.setupState && !api.setupState.installedModelIds?.length ? (
          <ImagesSetup api={api} />
        ) : selectedUrl && selected ? (
          <div className="relative flex w-full flex-1 items-center justify-center">
            <ImageMaskCanvas
              key={`${selected.id}:${masking}:${clears}`}
              url={selectedUrl}
              width={selected.width}
              height={selected.height}
              enabled={masking}
              brushSize={brushSize}
              erase={erase}
              alt={selected.prompt}
              onMask={(png) => setMask(png ? { itemId: selected.id, png } : null)}
              onBusy={setMaskBusy}
              onError={(error) =>
                toastManager.add({
                  type: "error",
                  title: "Could not prepare the brush mask",
                  description: error instanceof Error ? error.message : String(error),
                })
              }
            />
            {running ? (
              <div
                role="status"
                className="absolute inset-0 flex items-end justify-center bg-background/60 p-6"
              >
                <span className="rounded-lg bg-popover px-3 py-2 text-sm font-medium">
                  {running.totalSteps
                    ? `Working, step ${running.completedSteps ?? 0} of ${running.totalSteps}`
                    : "Working"}
                </span>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2.5 p-5 text-center">
            <PenLineIcon className="size-7 text-muted-foreground" />
            <p className="text-sm font-semibold">
              {running ? "Your image is being generated" : "Nothing to edit yet"}
            </p>
            <p className="text-sm text-muted-foreground">
              Pick an image from your Library, or drop a PNG here.
            </p>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => onChange({ view: "gallery" })}>
                Open Library
              </Button>
              {importLabel("min-h-7 border-input px-2.5 text-xs", "Upload")}
            </div>
          </div>
        )}
        {versions.length ? (
          <div
            className="flex max-w-full items-center gap-2 overflow-x-auto"
            role="group"
            aria-label="Image versions"
          >
            {versions.map((item) => {
              const url = api.imageUrl(item);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-label={`View ${item.modelLabel}, seed ${item.seed}`}
                  aria-pressed={selected?.id === item.id}
                  onClick={() => selectImage(item.id)}
                  className="size-12 shrink-0 overflow-hidden rounded-md border-2 border-transparent outline-hidden aria-pressed:border-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  {url ? (
                    <img src={url} alt="" loading="lazy" className="size-full object-cover" />
                  ) : null}
                </button>
              );
            })}
            <span className="ms-1 shrink-0 text-xs text-muted-foreground">
              {versions.length} {versions.length === 1 ? "version" : "versions"}
            </span>
          </div>
        ) : null}
      </section>
      <EditInspector
        tool={activeTool}
        onSubmit={apply}
        prompt={editPrompt}
        onPrompt={setEditPrompt}
        brushSize={brushSize}
        onBrushSize={setBrushSize}
        erase={erase}
        onErase={setErase}
        onClear={() => {
          setClears((count) => count + 1);
          setMask(null);
          setMaskBusy(false);
        }}
        editMode={editMode}
        onEditMode={setEditMode}
        expandSides={expandSides}
        onExpandSide={(side) =>
          setExpandSides((current) => {
            const next = new Set(current);
            if (!next.delete(side)) next.add(side);
            return next;
          })
        }
        expandAmount={expandAmount}
        onExpandAmount={setExpandAmount}
        size={
          !selected
            ? "No image"
            : activeTool === "expand"
              ? expandFits
                ? `${selected.width} x ${selected.height} to ${expandedWidth} x ${expandedHeight}`
                : expandSides.size === 0
                  ? "Pick a side"
                  : "Too large: 2048 px per side at most"
              : `${selected.width} x ${selected.height} to ${selected.width * 2} x ${selected.height * 2}`
        }
        modelLabel={
          activeTool === "upscale"
            ? (api.catalog.find((model) => model.id === "upscale")?.label ?? "Upscale")
            : (fluxModel?.label ?? "FLUX.2 klein 4B")
        }
        modelReady={modelReady}
        canApply={canApply}
        running={running}
        onCancel={() => running && void api.cancel(true, running.jobId)}
        onSeeModels={() => onChange({ view: "models" })}
        focusKey={focusKey}
      />
    </div>
  );
}
