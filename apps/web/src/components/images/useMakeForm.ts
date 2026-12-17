import { useId, useRef, useState } from "react";
import { dimensionsFor, estimateRunRange, needsConfirm, resolveSeed } from "./catalog.logic";
import { clampVariations } from "./images.logic";
import { IMAGE_KINDS, buildImagePrompt } from "./imagePrompt";
import type { CreateMemory } from "./useCreateMemory";
import type { ImagesApi } from "./useImagesCatalog";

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
