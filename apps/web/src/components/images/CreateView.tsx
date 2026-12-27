import { ImageIcon, MonitorIcon, PenLineIcon, RotateCcwIcon, StarIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { useMediaQuery } from "~/hooks/useMediaQuery";
import { cn } from "~/lib/utils";
import { ProgressBar } from "../commandCenter/charts";
import { Button } from "../ui/button";
import { randomSeed, secondsPerImage } from "./catalog.logic";
import { ImagesSetup } from "./ImagesSetup";
import { formatSeconds } from "./images.logic";
import type { GalleryItem } from "./imageTypes";
import { MakeFields, priceLine } from "./MakePanel";
import { EXAMPLE_PROMPT, useMakeForm, type MakeForm } from "./useMakeForm";
import type { CreateMemory } from "./useCreateMemory";
import type { GenerateRequest, ImagesApi } from "./useImagesCatalog";
import { Hint } from "./Hint";

const PHONE = "(max-width: 727px)";

/** One result tile: the picture or its state, the index and seed, and the hover actions. */
function ResultTile(props: {
  readonly item: GalleryItem;
  readonly index: number;
  readonly url: string | null;
  readonly status: string | null;
  readonly phone: boolean;
  readonly onEdit: (item: GalleryItem) => void;
  readonly onKeep: (item: GalleryItem, kept: boolean) => unknown;
  readonly onReuse: (item: GalleryItem) => void;
  readonly onRetry: (item: GalleryItem) => unknown;
}) {
  const { item, url } = props;
  const failed = item.status === "error" || item.status === "cancelled";
  const done = item.status === "done" && url !== null;
  return (
    <figure
      className={cn(
        "group relative m-0 aspect-square w-full overflow-hidden rounded-lg border border-border bg-card",
        item.status === "running" &&
          "bg-linear-to-r from-card via-surface-raised to-card motion-safe:animate-skeleton",
      )}
    >
      {done ? (
        <img
          src={url}
          alt={item.prompt}
          loading="lazy"
          className="size-full object-contain"
          draggable={false}
        />
      ) : null}
      {props.status !== null && !done ? (
        <div
          role={failed ? "alert" : "status"}
          className={cn(
            "absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center text-xs font-medium text-muted-foreground",
            failed && "bg-error-surface text-error-foreground",
          )}
        >
          <span className="wrap-anywhere">{props.status}</span>
          {failed ? (
            <Button size="sm" variant="outline" onClick={() => void props.onRetry(item)}>
              Retry
            </Button>
          ) : null}
        </div>
      ) : null}
      {done && !props.phone ? (
        <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100 motion-reduce:transition-none">
          <Hint tip="Edit this image">
            <Button
              size="icon-xs"
              variant="overlay"
              aria-label="Edit this image"
              onClick={() => props.onEdit(item)}
            >
              <PenLineIcon />
            </Button>
          </Hint>
          <Hint tip={item.kept ? "Remove from kept" : "Keep this image"}>
            <Button
              size="icon-xs"
              variant="overlay"
              aria-label={item.kept ? "Remove from kept" : "Keep this image"}
              aria-pressed={item.kept}
              onClick={() => void props.onKeep(item, !item.kept)}
            >
              <StarIcon className={item.kept ? "fill-current" : undefined} />
            </Button>
          </Hint>
          <Hint tip="Use these settings again">
            <Button
              size="icon-xs"
              variant="overlay"
              aria-label="Use these settings again"
              onClick={() => props.onReuse(item)}
            >
              <RotateCcwIcon />
            </Button>
          </Hint>
        </div>
      ) : null}
      {done ? (
        <figcaption className="absolute inset-x-0 bottom-0 flex justify-between gap-2 bg-linear-to-t from-black/70 to-transparent px-2 pt-4.5 pb-1.5 text-2xs font-medium text-white">
          <span>{props.index + 1}</span>
          <span className="font-mono opacity-80">seed {item.seed}</span>
        </figcaption>
      ) : null}
    </figure>
  );
}

/** A message that fills the results area: icon, title, text, one action. */
function Notice(props: {
  readonly icon?: ReactNode;
  readonly title: string;
  readonly children?: ReactNode;
  readonly action?: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2.5 p-5 text-center text-sm">
      {props.icon}
      <p className="font-semibold">{props.title}</p>
      {props.children ? <p className="max-w-80 text-muted-foreground">{props.children}</p> : null}
      {props.action}
    </div>
  );
}

/** The box in the design for an error or a reached cap. */
function Alert(props: {
  readonly tone: "error" | "warning";
  readonly title: string;
  readonly children: ReactNode;
  readonly actions: ReactNode;
}) {
  const error = props.tone === "error";
  return (
    <div className="flex flex-1 items-center justify-center p-5">
      <div
        role={error ? "alert" : "status"}
        className={cn(
          "flex w-full max-w-md flex-col gap-1.5 rounded-lg border p-3 text-sm",
          error ? "border-error/40 bg-error-surface" : "border-warning/40 bg-warning-surface",
        )}
      >
        <p
          className={cn(
            "font-semibold",
            error ? "text-error-foreground" : "text-warning-foreground",
          )}
        >
          {props.title}
        </p>
        <p className="wrap-anywhere">{props.children}</p>
        <div className="mt-1 flex gap-1.5">{props.actions}</div>
      </div>
    </div>
  );
}

/** The Create tab (Doop `FJuL4kTEp6`): controls on the left, this run's pictures on the right. */
export function CreateView({
  api,
  memory,
  onChange,
  notices,
  onEdit,
  onReuse,
}: {
  readonly api: ImagesApi;
  readonly memory: CreateMemory;
  readonly onChange: (patch: Partial<CreateMemory>) => void;
  /** The project picker, the setup card and the queue bar. */
  readonly notices: ReactNode;
  readonly onEdit: (item: GalleryItem) => void;
  readonly onReuse: (item: GalleryItem) => void;
}) {
  const phone = useMediaQuery(PHONE);
  const [pendingJobId, setPendingJobId] = useState<string | null>(null);
  const generate = async (request: GenerateRequest) => {
    const result = await api.generate(request);
    if (
      result &&
      typeof result === "object" &&
      "jobId" in result &&
      typeof result.jobId === "string"
    )
      setPendingJobId(result.jobId);
    return result;
  };
  const form = useMakeForm({ ...api, generate }, memory, onChange);
  const shown = api.items.filter((item) => !item.benchmark);
  const jobId = shown.some((item) => item.jobId === pendingJobId)
    ? pendingJobId
    : (shown[0]?.jobId ?? null);
  // The server lists newest first. A run reads in the order it was made.
  const run = shown.filter((item) => item.jobId === jobId).toReversed();
  const running = run.find((item) => item.status === "running");
  const waiting = run.filter((item) => item.status === "waiting");
  const done = run.filter((item) => item.status === "done");
  const failed = run.filter((item) => item.status === "error" || item.status === "cancelled");
  const active = running !== undefined || waiting.length > 0;
  const first = run[0];
  const runModel = api.catalog.find((entry) => entry.id === first?.modelId);
  const stepFraction =
    running?.totalSteps && running.completedSteps
      ? Math.min(1, running.completedSteps / running.totalSteps)
      : 0;
  const finished = done.length + failed.length;
  const progress = run.length > 0 ? (finished + stepFraction) / run.length : 0;
  const loading = running !== undefined && !running.totalSteps && done.length === 0;
  const secondsLeft = runModel
    ? Math.max(
        0,
        Math.round((run.length - finished - stepFraction) * secondsPerImage(runModel).seconds),
      )
    : null;
  const needsSetup =
    api.setup !== undefined &&
    api.setupState !== undefined &&
    !api.setupState.installedModelIds?.length;
  const noLocal = !api.catalog.some(
    (entry) => !entry.cloud && entry.state === "ready" && entry.fit !== "too-big",
  );
  const noCloud = !api.catalog.some((entry) => entry.cloud && entry.state === "ready");
  const noGpu = api.hardware.vramBytes === 0 && !api.hardware.unifiedMemory && noLocal && noCloud;
  const totalSeconds = done.reduce((sum, item) => sum + (item.seconds ?? 0), 0);

  const retryFailed = () => {
    for (const item of failed) void api.retry(item);
  };
  const moreLikeThese = () => {
    if (!first || runModel?.cloud) return;
    void generate({
      prompt: first.prompt,
      modelIds: [first.modelId],
      seed: randomSeed(),
      count: run.length,
      width: first.width,
      height: first.height,
      steps: null,
      guidance: null,
      sampler: null,
      negativePrompt: "",
    });
  };

  const body = (() => {
    if (needsSetup) return <ImagesSetup api={api} />;
    if (form.capReached)
      return (
        <Alert
          tone="warning"
          title="Monthly cap reached"
          actions={
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const local = api.catalog.find(
                  (entry) => !entry.cloud && entry.state === "ready" && entry.fit !== "too-big",
                );
                if (local) form.change({ modelIds: [local.id] });
              }}
            >
              Use This PC
            </Button>
          }
        >
          {`${api.cloud ? `$${api.cloud.month.spentUsd.toFixed(2)}` : "The cap"} spent on paid images this month. Images on this PC are still free.`}
        </Alert>
      );
    if (noGpu)
      return (
        <Notice
          icon={<MonitorIcon className="size-7 text-muted-foreground" />}
          title="This PC can't make images"
          action={
            <Button size="sm" onClick={() => onChange({ view: "models" })}>
              Add a key
            </Button>
          }
        >
          Local models need an NVIDIA graphics card. Add an OpenRouter or Gemini key to make images
          in the cloud.
        </Notice>
      );
    if (run.length === 0)
      return (
        <Notice
          icon={<ImageIcon className="size-7 text-muted-foreground" />}
          title="No images yet"
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => form.change({ prompt: EXAMPLE_PROMPT })}
            >
              Try an example
            </Button>
          }
        >
          Describe a picture in the prompt box, then press Create.
        </Notice>
      );
    if (loading)
      return (
        <div role="status" className="flex flex-1 flex-col items-center justify-center gap-2.5 p-5">
          <p className="font-semibold">Loading {first?.modelLabel}</p>
          <div className="w-4/5 max-w-80">
            <ProgressBar percent={40} label="Loading the model" />
          </div>
          {runModel ? (
            <p className="text-muted-foreground tabular-nums">
              First image after start, about{" "}
              {formatSeconds(runModel.loadSeconds + secondsPerImage(runModel).seconds)}
            </p>
          ) : null}
        </div>
      );
    if (done.length === 0 && !active && failed.length > 0)
      return (
        <Alert
          tone="error"
          title={
            failed.every((item) => item.status === "cancelled")
              ? "Stopped"
              : "Could not make the image"
          }
          actions={
            <Button size="sm" variant="outline" onClick={retryFailed}>
              Try again
            </Button>
          }
        >
          {failed[0]?.error ?? "The run stopped before the first image."}
        </Alert>
      );
    return (
      <div className="grid grid-cols-2 justify-center gap-2 min-[728px]:grid-cols-[repeat(2,minmax(0,318px))] min-[728px]:gap-3">
        {run.map((item, index) => {
          const queuedIndex = waiting.indexOf(item);
          return (
            <ResultTile
              key={item.id}
              item={item}
              index={index}
              url={api.imageUrl(item)}
              phone={phone}
              status={
                item.status === "running"
                  ? item.totalSteps
                    ? `Step ${item.completedSteps ?? 0} of ${item.totalSteps}`
                    : "Making it"
                  : item.status === "waiting"
                    ? queuedIndex === 0
                      ? "Next"
                      : "Waiting"
                    : failed.includes(item)
                      ? (item.error ?? "Stopped")
                      : null
              }
              onEdit={onEdit}
              onKeep={api.keep}
              onReuse={onReuse}
              onRetry={api.retry}
            />
          );
        })}
      </div>
    );
  })();

  const shownCount = done.length > 0 ? done.length : run.length;
  const heading =
    run.length > 0 && !needsSetup ? (
      <div className="flex items-baseline gap-2.5 text-sm">
        <span className="font-medium">
          {shownCount} {shownCount === 1 ? "image" : "images"}
        </span>
        <span className="min-w-0 truncate text-muted-foreground">
          {[
            first?.modelLabel,
            first?.width && first.height ? `${first.width} x ${first.height}` : null,
            totalSeconds > 0 ? formatSeconds(totalSeconds) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {!phone && done.length > 0 && !active && !runModel?.cloud ? (
          <Button size="sm" variant="outline" className="ms-auto" onClick={moreLikeThese}>
            More like these
          </Button>
        ) : null}
      </div>
    ) : null;

  const results = (
    <>
      {notices}
      {heading}
      {body}
    </>
  );

  if (phone)
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="flex flex-col gap-3.5 px-4 pt-3.5">
          <MakeFields api={api} form={form} memory={memory} phone />
          {results}
        </div>
        <div className="sticky bottom-0 mt-auto bg-linear-to-b from-transparent via-background via-30% to-background px-4 pt-3 pb-6">
          <RunBar
            form={form}
            phone
            running={active}
            loading={loading || (active && !running)}
            progress={progress}
            index={Math.min(run.length, finished + 1)}
            total={run.length}
            secondsLeft={secondsLeft}
            onCancel={() => void api.cancel(true, jobId ?? undefined)}
            hasPrompt={memory.prompt.trim() !== ""}
          />
        </div>
      </div>
    );

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <section
        aria-label="Controls"
        className="flex min-h-0 w-85 shrink-0 flex-col border-r border-border"
      >
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <MakeFields api={api} form={form} memory={memory} phone={false} />
        </div>
        <div className="border-t border-border px-4 py-3">
          <RunBar
            form={form}
            phone={false}
            running={active}
            loading={loading || (active && !running)}
            progress={progress}
            index={Math.min(run.length, finished + 1)}
            total={run.length}
            secondsLeft={secondsLeft}
            onCancel={() => void api.cancel(true, jobId ?? undefined)}
            hasPrompt={memory.prompt.trim() !== ""}
          />
        </div>
      </section>
      <section
        aria-label="Results"
        className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4"
      >
        {results}
      </section>
    </div>
  );
}

/** The bottom of the controls: price line, then Create, or the progress row while a run goes. */
function RunBar(props: {
  readonly form: MakeForm;
  readonly phone: boolean;
  readonly running: boolean;
  readonly loading: boolean;
  readonly progress: number;
  readonly index: number;
  readonly total: number;
  readonly secondsLeft: number | null;
  readonly hasPrompt: boolean;
  readonly onCancel: () => void;
}) {
  const { form } = props;
  if (props.running && !props.loading)
    return (
      <div role="status" className="flex items-center gap-2.5 text-xs">
        <span className="tabular-nums">
          {props.index} of {props.total}
        </span>
        <div className="min-w-0 flex-1">
          <ProgressBar percent={Math.round(props.progress * 100)} label="Image generation" />
        </div>
        {props.secondsLeft !== null ? (
          <span className="text-muted-foreground tabular-nums">
            {formatSeconds(props.secondsLeft)} left
          </span>
        ) : null}
        <Button size="sm" variant="ghost-muted" onClick={props.onCancel}>
          Cancel
        </Button>
      </div>
    );
  const line = priceLine(form);
  const label = props.running
    ? "Creating"
    : form.submitting
      ? "Starting"
      : form.confirming
        ? "Confirm generation"
        : props.hasPrompt
          ? `Create ${form.count} ${form.count === 1 ? "image" : "images"}`
          : "Create";
  const disabled =
    props.running ||
    !form.ready ||
    form.capReached ||
    !form.prompt ||
    form.prompt.length > 4000 ||
    form.submitting ||
    form.seed === "invalid";
  return (
    <div className="flex flex-col gap-2">
      {line ? (
        <div className="flex justify-between text-xs tabular-nums">
          <span>{line.left}</span>
          {line.right ? <span className="text-muted-foreground">{line.right}</span> : null}
        </div>
      ) : null}
      <Button
        type="submit"
        form={form.formId}
        disabled={disabled}
        variant={disabled ? "secondary" : "default"}
        className="w-full"
        size={props.phone ? "xl" : "lg"}
      >
        {label}
      </Button>
    </div>
  );
}
