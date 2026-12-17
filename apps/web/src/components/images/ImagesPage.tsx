import * as Schema from "effect/Schema";
import { FlaskConicalIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { useRememberedHeight } from "~/hooks/useRememberedHeight";
import { useAllEnvironmentShellsBootstrapped } from "~/state/entities";
import { usePrimaryEnvironmentId } from "~/state/environments";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { SidebarInset } from "../ui/sidebar";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Skeleton } from "../ui/skeleton";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { ASPECTS, SIZES, dimensionsFor } from "./catalog.logic";
import { CreateView } from "./CreateView";
import { ImagesHeader } from "./ImagesHeader";
import { WorkbenchView } from "./WorkbenchView";
import { GalleryView } from "./GalleryView";
import { ImagesQueueBar } from "./ImagesQueueBar";
import { describeQueue, sourcePhase } from "./images.logic";
import type { GalleryItem } from "./imageTypes";
import { ModelsView } from "./ModelsView";
import { AddressField, SetupCard } from "./SetupCard";
import { useCreateMemory, type CreateMemory, type ImagesView } from "./useCreateMemory";
import { useImagesCatalog, type ImagesApi, type PreviewSettings } from "./useImagesCatalog";
import { useImagesLive } from "./useImagesLive";
import { ImagesCloudControls } from "./ImagesCloudControls";
import { ImagesStorageControls } from "./ImagesStorageControls";
import {
  AlertDialog,
  AlertDialogPopup,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogClose,
} from "../ui/alert-dialog";

/** Finds the aspect and size presets that give these pixels. Null when no preset matches. */
function presetsFor(width: number, height: number): Pick<CreateMemory, "aspect" | "size"> | null {
  for (const aspect of ASPECTS) {
    for (const size of SIZES) {
      const dims = dimensionsFor(aspect.id, size.id);
      if (dims.width === width && dims.height === height)
        return { aspect: aspect.id, size: size.id };
    }
  }
  return null;
}

/** Dev-only switches for the sample data: card size, ComfyUI state, catalog size, empty gallery. */
function PreviewMenu(props: {
  readonly preview: PreviewSettings;
  readonly onChange: (patch: Partial<PreviewSettings>) => void;
}) {
  const { preview, onChange } = props;
  const row = (
    label: string,
    checked: boolean,
    key: "sample" | "online" | "bigCatalog" | "emptyGallery",
  ) => (
    <label className="flex min-h-9 items-center justify-between gap-4 text-sm">
      {label}
      <Switch checked={checked} onCheckedChange={(value) => onChange({ [key]: value })} />
    </label>
  );
  return (
    <Popover>
      <PopoverTrigger render={<Button size="sm" variant="ghost" />}>
        <FlaskConicalIcon />
        Test data
      </PopoverTrigger>
      <PopoverPopup className="w-72">
        <PopoverTitle className="mb-2">Test data (dev only)</PopoverTitle>
        <div className="flex flex-col gap-1">
          {row("Use sample data", preview.sample, "sample")}
          {preview.sample ? (
            <>
              <span className="text-sm">Graphics card</span>
              <ToggleGroup
                aria-label="Graphics card"
                className="w-full *:flex-1"
                value={[preview.gpu]}
                onValueChange={(next) => {
                  const gpu = next[0];
                  if (gpu === "6" || gpu === "12" || gpu === "24") onChange({ gpu });
                }}
              >
                <Toggle value="6">6 GB</Toggle>
                <Toggle value="12">12 GB</Toggle>
                <Toggle value="24">24 GB</Toggle>
              </ToggleGroup>
              {row("ComfyUI connected", preview.online, "online")}
              {row("20 models", preview.bigCatalog, "bigCatalog")}
              {row("Empty gallery", preview.emptyGallery, "emptyGallery")}
            </>
          ) : null}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

const BADGE = {
  checking: { variant: "secondary", text: "Checking ComfyUI..." },
  online: { variant: "success", text: "ComfyUI connected" },
  offline: { variant: "warning", text: "ComfyUI not found" },
} as const;

function ConnectionBadge(props: { readonly api: ImagesApi }) {
  const { source } = props.api;
  const phase = props.api.setupState?.phase === "ready" ? "online" : sourcePhase(source);
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            className="rounded-sm pointer-coarse:-my-2.5 pointer-coarse:py-2.5 outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          />
        }
      >
        <Badge variant={BADGE[phase].variant} size="lg">
          {props.api.setupState?.phase === "ready" ? "Ready on this computer" : BADGE[phase].text}
        </Badge>
      </PopoverTrigger>
      <PopoverPopup className="w-80">
        <PopoverTitle className="mb-1">Connection</PopoverTitle>
        <p className="mb-3 text-sm text-muted-foreground">
          {source.online ? `ComfyUI answers at ${source.baseUrl}.` : source.message}
        </p>
        <AddressField baseUrl={source.baseUrl} onSave={props.api.setBaseUrl} />
      </PopoverPopup>
    </Popover>
  );
}

/** The setup card. While the check runs it keeps the height it had, so nothing below it jumps. */
function SetupSlot(props: {
  readonly api: ImagesApi;
  readonly show: boolean;
  readonly offline: boolean;
  readonly checking: boolean;
}) {
  const slot = useRememberedHeight("images-setup", props.checking);
  if (!props.show) return null;
  const { api } = props;
  return (
    <div
      ref={slot.ref}
      style={slot.minHeight === undefined ? undefined : { minHeight: slot.minHeight }}
    >
      {props.offline ? (
        <SetupCard
          source={api.source}
          checking={api.checking}
          onRecheck={api.recheck}
          onSaveAddress={api.setBaseUrl}
        />
      ) : (
        <Skeleton
          shape="card"
          className="h-40"
          style={slot.minHeight === undefined ? undefined : { height: slot.minHeight }}
        />
      )}
    </div>
  );
}

const VIEWS: ReadonlyArray<{ id: ImagesView; label: string }> = [
  { id: "create", label: "Create" },
  { id: "edit", label: "Edit" },
  { id: "gallery", label: "Library" },
  { id: "models", label: "Models" },
];

const PICKER_SHOWN_KEY = "t3code:images-project-picker";
const SETUP_SHOWN_KEY = "t3code:images-setup-shown";

/** Make pictures with models on this computer, compare models and keep the best results. */
function ImagesPageBody({
  api,
  previewControls,
}: {
  readonly api: ImagesApi;
  readonly previewControls?: ReactNode;
}) {
  const sample = api.mode === "sample";
  const [memory, patch] = useCreateMemory();
  const [deleteCandidate, setDeleteCandidate] = useState<GalleryItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { items, catalog } = api;
  // Projects arrive with the environment shell, after the first paint. Until then the picker
  // keeps the slot it had on the last visit, so the form below does not drop when it shows.
  const shellsReady = useAllEnvironmentShellsBootstrapped();
  const showPicker = api.projects.length > 1;
  const [hadPicker, setHadPicker] = useLocalStorage(PICKER_SHOWN_KEY, false, Schema.Boolean);
  useEffect(() => {
    if (shellsReady) setHadPicker(showPicker);
  }, [shellsReady, showPicker, setHadPicker]);
  // The setup card shows only after the image server check. While it checks, the card keeps the
  // slot it had on the last visit, so the form below does not drop when the check ends offline.
  const checkingSource = !api.ready || sourcePhase(api.source) === "checking";
  const offline = api.ready && !api.setupState && sourcePhase(api.source) === "offline";
  const [wasOffline, setWasOffline] = useLocalStorage(SETUP_SHOWN_KEY, false, Schema.Boolean);
  useEffect(() => {
    if (!checkingSource) setWasOffline(offline);
  }, [checkingSource, offline, setWasOffline]);
  const queue = useMemo(() => describeQueue(items), [items]);
  const [editItemId, setEditItemId] = useState<string | null>(null);
  // The Create tab shows its own run. The bar there appears only when other runs wait too.
  const otherRuns = useMemo(
    () =>
      new Set(
        items
          .filter((item) => item.status === "running" || item.status === "waiting")
          .map((item) => item.jobId),
      ).size > 1,
    [items],
  );

  const reuse = useCallback(
    (item: GalleryItem) => {
      const runModels = [
        ...new Set(
          items.filter((entry) => entry.jobId === item.jobId).map((entry) => entry.modelId),
        ),
      ];
      patch({
        view: "create",
        prompt: item.prompt,
        modelIds: runModels,
        seedMode: "fixed",
        seed: String(item.seed),
        steps: item.steps,
        guidance: item.guidance,
        sampler: item.sampler,
        negativePrompt: item.negativePrompt,
        ...presetsFor(item.width, item.height),
      });
    },
    [items, patch],
  );
  const lockSeed = useCallback(
    (item: GalleryItem) =>
      patch({ view: "create", seedMode: "fixed", seed: String(item.seed), seedLocked: true }),
    [patch],
  );
  const galleryActions = {
    imageUrl: api.imageUrl,
    onKeep: api.keep,
    onRetry: api.retry,
    onRemove: api.remove ? setDeleteCandidate : undefined,
    onReuse: reuse,
    onLockSeed: lockSeed,
  };

  const notices = (
    <>
      {showPicker || (!shellsReady && hadPicker) ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          {!showPicker && !shellsReady && hadPicker ? (
            <Skeleton className="h-9 w-48 sm:h-8" />
          ) : null}
          {showPicker ? (
            <Select
              value={api.projectId ?? ""}
              onValueChange={(value) => value && api.setProjectId(value)}
            >
              <SelectTrigger aria-label="Project" className="w-48">
                <SelectValue>
                  {api.projects.find((project) => project.id === api.projectId)?.title ??
                    "Choose a project"}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup alignItemWithTrigger={false}>
                {api.projects.map((project) => (
                  <SelectItem key={project.id} value={project.id}>
                    {project.title}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          ) : null}
        </div>
      ) : null}

      <SetupSlot
        api={api}
        show={offline || (checkingSource && wasOffline)}
        offline={offline}
        checking={checkingSource}
      />

      {memory.view !== "create" || otherRuns ? (
        <ImagesQueueBar queue={queue} clockSkew={api.clockSkew} onCancel={api.cancel} />
      ) : null}
    </>
  );

  return (
    <SidebarInset className="h-full min-h-0 overflow-hidden overscroll-y-none isolate">
      <AlertDialog
        open={deleteCandidate !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteCandidate(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this image?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the image and its Recipe from the project.
              {deleteCandidate?.kept ? " It also removes the kept copy." : ""} You cannot undo this
              action.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" disabled={deleting} />}>
              Cancel
            </AlertDialogClose>
            <Button
              variant="destructive"
              disabled={deleting}
              onClick={() => {
                if (!deleteCandidate || !api.remove) return;
                setDeleting(true);
                void Promise.resolve(api.remove(deleteCandidate))
                  .then((result) => {
                    if (result !== false) setDeleteCandidate(null);
                  })
                  .finally(() => setDeleting(false));
              }}
            >
              {deleting ? "Deleting" : "Delete image"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
      <ImagesHeader
        actions={
          <>
            {sample ? (
              <Badge variant="outline" size="lg">
                Sample data
              </Badge>
            ) : null}
            {api.source.online || api.setupState?.phase === "ready" ? null : (
              <ConnectionBadge api={api} />
            )}
            {api.setupState?.phase === "downloading" || api.setupState?.phase === "extracting" ? (
              <Button size="sm" variant="outline" onClick={() => void api.cancel(true)}>
                Cancel setup
              </Button>
            ) : null}
            {memory.view === "gallery" ? <ImagesStorageControls api={api} /> : null}
            <ImagesCloudControls api={api} />
            {previewControls}
          </>
        }
        tabs={VIEWS}
        active={memory.view}
        onSelect={(view) => {
          setEditItemId(null);
          patch({ view: view as ImagesView });
        }}
      />
      <div
        role="tabpanel"
        id="images-panel"
        aria-labelledby={`images-tab-${memory.view}`}
        className={cn(
          "flex min-h-0 min-w-0 flex-1 flex-col bg-background scrollbar-gutter-both",
          memory.view !== "create" && "overflow-y-auto",
        )}
      >
        {memory.view === "create" ? (
          <CreateView
            api={api}
            memory={memory}
            onChange={patch}
            notices={notices}
            onEdit={(item) => {
              setEditItemId(item.id);
              patch({ view: "edit" });
            }}
            onReuse={reuse}
          />
        ) : (
          <div className="mx-auto flex w-full max-w-[1500px] flex-col gap-5 p-4 sm:p-6">
            {notices}
            {memory.view === "edit" ? (
              <WorkbenchView api={api} onChange={patch} focusItemId={editItemId} />
            ) : memory.view === "models" ? (
              <ModelsView
                catalog={catalog}
                hardware={api.hardware}
                items={items}
                selectedIds={memory.modelIds}
                online={api.source.online}
                onSelect={(modelIds) => patch({ modelIds })}
                onInstall={api.install}
                onBenchmark={(ids) => {
                  api.runBenchmark(ids);
                  patch({ view: "gallery" });
                }}
                onDone={() => patch({ view: "create" })}
              />
            ) : (
              <GalleryView items={items} {...galleryActions} />
            )}
          </div>
        )}
      </div>
    </SidebarInset>
  );
}

function LiveImagesPage() {
  return <ImagesPageBody api={useImagesLive()} />;
}

function PreviewImagesPage() {
  const sampleApi = useImagesCatalog();
  const liveApi = useImagesLive();
  return (
    <ImagesPageBody
      api={sampleApi.preview.sample ? sampleApi : liveApi}
      previewControls={
        <PreviewMenu preview={sampleApi.preview} onChange={sampleApi.patchPreview} />
      }
    />
  );
}

/** Waits for the environment id first: picture addresses cannot be asked for without it. */
export function ImagesPage() {
  const environmentId = usePrimaryEnvironmentId();
  if (environmentId === null) {
    return (
      <SidebarInset className="h-full min-h-0 items-center justify-center">
        <Spinner />
      </SidebarInset>
    );
  }
  return import.meta.env.DEV ? <PreviewImagesPage /> : <LiveImagesPage />;
}
