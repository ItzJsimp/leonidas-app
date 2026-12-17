import { ChevronDownIcon, CloudIcon, MonitorIcon, SparklesIcon } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { toastManager } from "../ui/toast";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import { Toggle } from "../ui/toggle";
import { DictationTextarea } from "../voice/DictationTextarea";
import {
  ASPECTS,
  SIZES,
  dimensionsFor,
  estimateRunRange,
  formatUsd,
  formatRange,
  needsConfirm,
  resolveSeed,
} from "./catalog.logic";
import { clampVariations } from "./images.logic";
import { IMAGE_KINDS, buildImagePrompt } from "./imagePrompt";
import type { CreateMemory } from "./useCreateMemory";
import type { ImagesApi } from "./useImagesCatalog";

/** The preset chips. The design names them by what they make, not by the asset type. */
const PRESETS: ReadonlyArray<{ id: (typeof IMAGE_KINDS)[number]["id"]; label: string }> = [
  { id: "product", label: "Photo" },
  { id: "logo", label: "Logo" },
  { id: "game", label: "Game art" },
  { id: "poster", label: "Poster" },
  { id: "icon", label: "Icon" },
];
const COUNTS = [1, 2, 4];
const STEP_CHOICES = [4, 8, 12, 16, 20, 30, 40, 50];
const LABEL = "text-xs font-medium text-muted-foreground";

export const EXAMPLE_PROMPT =
  "A red fox in the wild, golden morning light, shallow depth of field, shot on 85 mm";

/** Everything the Create screen derives from the form: the model, the price, whether Create may run. */
export function useMakeForm(
  api: ImagesApi,
  memory: CreateMemory,
  onChange: (patch: Partial<CreateMemory>) => void,
) {
  const formId = useId();
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(false);
  const kind = IMAGE_KINDS.find((entry) => entry.id === memory.assetKind) ?? IMAGE_KINDS[5];
  const rule = memory.helperText || kind.rule;
  const prompt = buildImagePrompt(memory.prompt, rule, memory.promptHelper ?? false);
  const requestedModel = api.catalog.find((entry) => entry.id === memory.modelIds[0]);
  const model =
    requestedModel?.state === "ready"
      ? requestedModel
      : (api.catalog.find(
          (entry) => entry.state === "ready" && entry.fit !== "too-big" && !entry.cloud,
        ) ?? requestedModel);
  const count = clampVariations(memory.count);
  const range = estimateRunRange(model ? [model] : [], count);
  const dimensions = dimensionsFor(memory.aspect, memory.size);
  const seed = resolveSeed(memory.seedMode, memory.seed);
  // A cloud model needs only its key. It never waits for this computer's engine.
  const ready =
    model?.state === "ready" &&
    (model.cloud === true ||
      (model.fit !== "too-big" &&
        (api.source.online ||
          api.setupState?.phase === "ready" ||
          (api.setupState?.installedModelIds?.includes(model.id) ?? false)) &&
        api.setupState?.phase !== "downloading" &&
        api.setupState?.phase !== "extracting"));
  const price = model?.cloud
    ? model.priceUsd === undefined
      ? null
      : model.priceUsd * count
    : null;
  const month = api.cloud?.month;
  const capLeft =
    month && month.capUsd !== null ? Math.max(0, month.capUsd - month.spentUsd) : null;
  const capReached = model?.cloud === true && month?.capUsd != null && capLeft === 0;
  const change = (patch: Partial<CreateMemory>) => {
    setConfirming(false);
    onChange(patch);
  };
  const submit = async () => {
    if (pending.current || !ready || capReached) return;
    if (!prompt || prompt.length > 4000 || seed === "invalid" || !model) return;
    if (needsConfirm(range) && !confirming) {
      setConfirming(true);
      return;
    }
    pending.current = true;
    setSubmitting(true);
    setConfirming(false);
    try {
      await api.generate({
        prompt,
        modelIds: [model.id],
        seed,
        count,
        ...dimensions,
        steps: api.canAdjust ? memory.steps : null,
        guidance: null,
        sampler: api.canAdjust ? memory.sampler : null,
        negativePrompt: "",
      });
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  };
  return {
    formId,
    kind,
    rule,
    prompt,
    model,
    count,
    range,
    dimensions,
    seed,
    ready,
    price,
    capLeft,
    capReached,
    confirming,
    submitting,
    change,
    submit,
  };
}
export type MakeForm = ReturnType<typeof useMakeForm>;

function Chip(props: {
  label: string;
  pressed: boolean;
  onPress: () => void;
  aria?: string;
  tight?: boolean;
}) {
  return (
    <Toggle
      variant="chip"
      size={props.tight ? "chip-tight" : "chip"}
      pressed={props.pressed}
      onPressedChange={props.onPress}
      aria-label={props.aria}
    >
      {props.label}
    </Toggle>
  );
}

function Field(props: { label?: string | undefined; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {props.label ? (
        <label className={LABEL} htmlFor={props.htmlFor}>
          {props.label}
        </label>
      ) : null}
      {props.children}
    </div>
  );
}

/** The prompt box: text, voice, Enhance and the character count. */
function PromptField(props: { api: ImagesApi; form: MakeForm; memory: CreateMemory }) {
  const { api, form, memory } = props;
  const [aiConsent, setAiConsent] = useState(false);
  const [improving, setImproving] = useState(false);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const improve = async () => {
    if (!api.improvePrompt || improving) return;
    setImproving(true);
    try {
      setSuggestion(await api.improvePrompt(memory.prompt));
    } catch (error) {
      toastManager.add({
        type: "error",
        title: "Could not improve the prompt",
        description: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setImproving(false);
    }
  };
  return (
    <div className="flex flex-col gap-2.5">
      <div className="rounded-xl border border-input-strong bg-card px-3 pt-3 pb-2 focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring">
        <div className="[&_textarea]:max-h-48 [&_textarea]:min-h-19 [&_textarea]:px-0 [&_textarea]:py-0 [&_textarea]:text-sm [&_textarea]:leading-snug max-sm:[&_textarea]:min-h-11">
          <DictationTextarea
            aria-label="Describe your image"
            placeholder="Describe the picture you want"
            value={memory.prompt}
            maxLength={4000}
            unstyled
            onChange={(event) => form.change({ prompt: event.target.value })}
          />
        </div>
        <div className="mt-1.5 flex min-h-7 items-center justify-between">
          {api.improvePrompt ? (
            <Button
              type="button"
              variant="ghost-muted"
              size="sm"
              className="-ms-1.5"
              disabled={!memory.prompt.trim() || improving}
              onClick={() => setAiConsent(true)}
            >
              <SparklesIcon />
              {improving ? "Improving" : "Enhance"}
            </Button>
          ) : (
            <span />
          )}
          <span className="font-mono text-2xs text-muted-foreground tabular-nums max-sm:hidden">
            {memory.prompt.length} / 4000
          </span>
        </div>
      </div>
      {aiConsent ? (
        <div className="flex flex-col gap-2 rounded-lg border border-border p-3 text-xs">
          <p>
            This sends your description to the AI account selected for text generation in Settings.
            It uses that account's allowance.
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              disabled={improving}
              onClick={() => {
                setAiConsent(false);
                void improve();
              }}
            >
              Send description
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setAiConsent(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
      {suggestion !== null ? (
        <div className="flex flex-col gap-2.5">
          <p className="text-sm text-muted-foreground line-through">{memory.prompt}</p>
          <div className="rounded-lg border border-state bg-state/10 text-sm [&_textarea]:px-2.5 [&_textarea]:py-2">
            <Textarea
              aria-label="Improved prompt suggestion"
              value={suggestion}
              maxLength={4000}
              unstyled
              onChange={(event) => setSuggestion(event.target.value)}
            />
          </div>
          <div className="flex gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!suggestion.trim()}
              onClick={() => {
                form.change({ prompt: suggestion });
                setSuggestion(null);
              }}
            >
              Use this
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setSuggestion(null)}>
              Keep mine
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** The left column of the studio panel: prompt, preset, source, model, shape, count, Advanced. */
export function MakeFields({
  api,
  form,
  memory,
  phone,
}: {
  readonly api: ImagesApi;
  readonly form: MakeForm;
  readonly memory: CreateMemory;
  readonly phone: boolean;
}) {
  const id = useId();
  const { model, dimensions, change } = form;
  const [advanced, setAdvanced] = useState(!phone);
  const [editingRule, setEditingRule] = useState(false);
  const cloud = model?.cloud === true;
  const hasCloud = api.catalog.some((entry) => entry.cloud);
  const models = api.catalog.filter((entry) => (entry.cloud === true) === cloud);
  const pickSource = (wantCloud: boolean) => {
    const pool = api.catalog.filter((entry) => (entry.cloud === true) === wantCloud);
    const next =
      pool.find((entry) => entry.state === "ready" && entry.fit !== "too-big") ?? pool[0];
    if (next) change({ modelIds: [next.id] });
  };
  const sourceLabel = (
    <span className="flex min-w-0 items-center gap-2">
      {cloud ? <CloudIcon className="size-3.5" /> : <MonitorIcon className="size-3.5" />}
      <span className="truncate">{cloud ? "Cloud" : "This PC"}</span>
    </span>
  );
  const pickPreset = (entry: (typeof IMAGE_KINDS)[number], pressed: boolean) => {
    const target = pressed ? entry : IMAGE_KINDS[5];
    const preferred = target.models.find((modelId) =>
      api.catalog.some(
        (item) => item.id === modelId && item.state === "ready" && item.fit !== "too-big",
      ),
    );
    change({
      assetKind: target.id,
      promptHelper: target.id !== "anything",
      helperText: "",
      ...(preferred ? { modelIds: [preferred] } : {}),
    });
  };
  const aspectLabel = (aspect: { w: number; h: number }) => `${aspect.w}:${aspect.h}`;
  const currentAspect = ASPECTS.find((aspect) => aspect.id === memory.aspect) ?? { w: 1, h: 1 };
  const steps = model?.defaults.steps;
  const stepOptions =
    model && steps !== undefined
      ? [...new Set([...STEP_CHOICES, steps])]
          .filter((value) => value >= model.ranges.steps.min && value <= model.ranges.steps.max)
          .toSorted((a, b) => a - b)
      : [];
  const advancedGrid = (
    <div className="grid grid-cols-2 gap-2.5">
      <Field label="Seed" htmlFor={`${id}-seed`}>
        <Select
          value={memory.seedMode}
          onValueChange={(value) => {
            if (value === "random") change({ seedMode: "random", seed: "" });
            if (value === "fixed") change({ seedMode: "fixed" });
          }}
        >
          <SelectTrigger id={`${id}-seed`} variant="field" size="sm">
            <SelectValue>{memory.seedMode === "random" ? "Random" : "Fixed"}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            <SelectItem value="random">Random</SelectItem>
            <SelectItem value="fixed">Fixed</SelectItem>
          </SelectPopup>
        </Select>
      </Field>
      {api.canAdjust && model ? (
        <Field label="Steps" htmlFor={`${id}-steps`}>
          <Select
            value={String(memory.steps ?? model.defaults.steps)}
            onValueChange={(value) => value && change({ steps: Number(value) })}
          >
            <SelectTrigger id={`${id}-steps`} variant="field" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {stepOptions.map((value) => (
                <SelectItem key={value} value={String(value)}>
                  {value}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </Field>
      ) : null}
      <Field label="Size" htmlFor={`${id}-size`}>
        <Select
          value={memory.size}
          onValueChange={(value) => {
            const next = SIZES.find((entry) => entry.id === value);
            if (next) change({ size: next.id });
          }}
        >
          <SelectTrigger id={`${id}-size`} variant="field" size="sm">
            <SelectValue>
              {dimensions.width} x {dimensions.height}
            </SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {SIZES.map((size) => {
              const dims = dimensionsFor(memory.aspect, size.id);
              return (
                <SelectItem key={size.id} value={size.id}>
                  {size.label} · {dims.width} x {dims.height}
                </SelectItem>
              );
            })}
          </SelectPopup>
        </Select>
      </Field>
      {api.canAdjust && model && model.samplers.length > 0 ? (
        <Field label="Sampler" htmlFor={`${id}-sampler`}>
          <Select
            value={memory.sampler ?? model.defaults.sampler}
            onValueChange={(value) => value && change({ sampler: value })}
          >
            <SelectTrigger id={`${id}-sampler`} variant="field" size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              {model.samplers.map((sampler) => (
                <SelectItem key={sampler} value={sampler}>
                  {sampler}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </Field>
      ) : null}
    </div>
  );
  const advancedBody = (
    <div className="flex flex-col gap-3">
      {advancedGrid}
      {memory.seedMode === "fixed" ? (
        <Input
          aria-label="Seed number"
          inputMode="numeric"
          placeholder="Seed number"
          value={memory.seed}
          onChange={(event) => change({ seed: event.target.value })}
        />
      ) : null}
      {form.seed === "invalid" ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="self-start"
          onClick={() => change({ seedMode: "random", seed: "" })}
        >
          Reset the invalid seed
        </Button>
      ) : null}
      <label htmlFor={`${id}-helper`} className="flex items-center justify-between gap-2 text-sm">
        <span>Prompt helper</span>
        <Switch
          id={`${id}-helper`}
          checked={memory.promptHelper ?? false}
          onCheckedChange={(checked) => change({ promptHelper: checked })}
        />
      </label>
      {memory.promptHelper ? (
        editingRule ? (
          <Textarea
            aria-label="Prompt helper text"
            value={form.rule}
            maxLength={1000}
            onChange={(event) => change({ helperText: event.target.value })}
            onBlur={() => setEditingRule(false)}
          />
        ) : (
          <div className="text-xs text-muted-foreground">
            {form.rule || "Choose a preset to add a prompt rule."}{" "}
            <button
              type="button"
              className="rounded-sm underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              onClick={() => setEditingRule(true)}
            >
              Edit
            </button>
          </div>
        )
      ) : null}
    </div>
  );
  const modelSelect = (
    <Select
      value={model?.id ?? null}
      onValueChange={(value) => value && change({ modelIds: [value] })}
    >
      <SelectTrigger id={`${id}-model`} aria-label="Model" variant="field" size="sm">
        <SelectValue>{model?.label ?? "Choose a model"}</SelectValue>
      </SelectTrigger>
      <SelectPopup>
        {models.map((entry) => (
          <SelectItem
            key={entry.id}
            value={entry.id}
            disabled={entry.state !== "ready" || entry.fit === "too-big"}
          >
            {entry.label}
            {entry.priceUsd === undefined ? "" : ` · ${formatUsd(entry.priceUsd)}`}
            {entry.state === "ready"
              ? ""
              : entry.cloud
                ? " · Add a key in Models"
                : " · Not installed"}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
  const sourceSelect = (
    <Select
      value={cloud ? "cloud" : "local"}
      onValueChange={(value) => {
        if (value === "cloud" || value === "local") pickSource(value === "cloud");
      }}
      disabled={!hasCloud}
    >
      <SelectTrigger id={`${id}-source`} aria-label="Source" variant="field" size="sm">
        <SelectValue>{sourceLabel}</SelectValue>
      </SelectTrigger>
      <SelectPopup>
        <SelectItem value="local">This PC</SelectItem>
        <SelectItem value="cloud">Cloud</SelectItem>
      </SelectPopup>
    </Select>
  );
  return (
    <form
      id={form.formId}
      aria-label="Make an image"
      onSubmit={(event) => {
        event.preventDefault();
        void form.submit();
      }}
      className="flex flex-col gap-4 max-[727px]:gap-3.5"
    >
      <PromptField api={api} form={form} memory={memory} />
      <div role="group" aria-label="Preset" className="flex flex-col gap-2">
        {phone ? null : <span className={LABEL}>Preset</span>}
        <div className="flex gap-1.5 max-[727px]:overflow-x-auto min-[728px]:flex-wrap">
          {PRESETS.map((preset) => {
            const entry = IMAGE_KINDS.find((item) => item.id === preset.id);
            if (!entry) return null;
            return (
              <Chip
                key={preset.id}
                label={preset.label}
                pressed={form.kind.id === preset.id}
                onPress={() => pickPreset(entry, form.kind.id !== preset.id)}
              />
            );
          })}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label={phone ? undefined : "Source"} htmlFor={`${id}-source`}>
          {sourceSelect}
        </Field>
        <Field label={phone ? undefined : "Model"} htmlFor={`${id}-model`}>
          {modelSelect}
        </Field>
      </div>
      {phone ? (
        <div className="flex items-center gap-2">
          <Select
            value={memory.aspect}
            onValueChange={(value) => {
              const next = ASPECTS.find((entry) => entry.id === value);
              if (next) change({ aspect: next.id });
            }}
          >
            <SelectTrigger aria-label="Shape" variant="chip-active" size="chip">
              <SelectValue>{aspectLabel(currentAspect)}</SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {ASPECTS.map((aspect) => (
                <SelectItem key={aspect.id} value={aspect.id}>
                  {aspectLabel(aspect)} · {aspect.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          <Select
            value={String(form.count)}
            onValueChange={(value) => value && change({ count: Number(value) })}
          >
            <SelectTrigger aria-label="Images" variant="chip" size="chip">
              <SelectValue>
                {form.count} {form.count === 1 ? "image" : "images"}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup>
              {COUNTS.map((value) => (
                <SelectItem key={value} value={String(value)}>
                  {value} {value === 1 ? "image" : "images"}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
          <button
            type="button"
            aria-expanded={advanced}
            className="ms-auto inline-flex min-h-11 items-center gap-1 rounded-sm text-sm font-medium focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onClick={() => setAdvanced((open) => !open)}
          >
            Advanced
            <ChevronDownIcon
              className={cn("size-3.5 text-muted-foreground", advanced && "rotate-180")}
            />
          </button>
        </div>
      ) : (
        <div className="flex gap-4">
          <div role="group" aria-label="Shape" className="flex flex-col gap-2">
            <span className={LABEL}>Shape</span>
            <div className="flex gap-1">
              {ASPECTS.map((aspect) => (
                <Chip
                  key={aspect.id}
                  label={aspectLabel(aspect)}
                  tight
                  pressed={memory.aspect === aspect.id}
                  onPress={() => change({ aspect: aspect.id })}
                />
              ))}
            </div>
          </div>
          <div role="group" aria-label="Images" className="flex flex-col gap-2">
            <span className={LABEL}>Images</span>
            <div className="flex gap-1">
              {COUNTS.map((value) => (
                <Chip
                  key={value}
                  label={String(value)}
                  tight
                  aria={`${value} ${value === 1 ? "image" : "images"}`}
                  pressed={form.count === value}
                  onPress={() => change({ count: value })}
                />
              ))}
            </div>
          </div>
        </div>
      )}
      {phone ? (
        advanced ? (
          advancedBody
        ) : null
      ) : (
        <div className="flex flex-col gap-3 border-t border-border pt-3">
          <button
            type="button"
            aria-expanded={advanced}
            className="flex items-center justify-between rounded-sm text-sm font-medium focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onClick={() => setAdvanced((open) => !open)}
          >
            Advanced
            <ChevronDownIcon
              className={cn("size-3.5 text-muted-foreground", advanced && "rotate-180")}
            />
          </button>
          {advanced ? advancedBody : null}
        </div>
      )}
      {form.prompt.length > 4000 ? (
        <p role="alert" className="text-xs text-error-foreground">
          Shorten the prompt or the helper text to 4,000 characters.
        </p>
      ) : null}
    </form>
  );
}

/** Text of the price line over the Create button. Local runs show it only before a confirm. */
export function priceLine(form: MakeForm): { left: string; right: string | null } | null {
  const noun = `${form.count} ${form.count === 1 ? "image" : "images"}`;
  if (form.price !== null)
    return {
      left: `about ${formatUsd(form.price)} for ${noun}`,
      right: form.capLeft === null ? null : `${formatUsd(form.capLeft)} left`,
    };
  if (form.model?.cloud) return { left: `${noun}, price unknown`, right: null };
  if (form.confirming) return { left: `about ${formatRange(form.range)} for ${noun}`, right: null };
  return null;
}
