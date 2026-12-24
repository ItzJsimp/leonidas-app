import type { EnvironmentId, ProviderInstanceId } from "@t3tools/contracts";

import { modelPickerModelKey } from "../components/chat/modelPickerKeys";
import type { ModelEsque } from "../components/chat/providerIconUtils";
import {
  NO_PARETO_PICKS,
  paretoPicks,
  type ParetoPicks,
  type ValueModel,
} from "../lib/paretoPicks";
import { effortDescriptorOf } from "../lib/modelBenchmarks";
import { isProviderInstancePickerReady, type ProviderInstanceEntry } from "../providerInstances";
import { useEnvironmentQuery } from "../state/query";
import { serverEnvironment } from "../state/server";
import { useNowMinute } from "./useNowMinute";

/** Current models of every ready account, the way the picker lists them. */
export function connectedValueModels(
  instanceEntries: ReadonlyArray<ProviderInstanceEntry>,
  modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>,
): ReadonlyArray<ValueModel> {
  return instanceEntries.filter(isProviderInstancePickerReady).flatMap((entry) => {
    const effortsBySlug = new Map(
      entry.models.map((model) => [
        model.slug,
        effortDescriptorOf(model)?.options.map((option) => option.id) ?? [],
      ]),
    );
    return (modelOptionsByInstance.get(entry.instanceId) ?? [])
      .filter((option) => !option.isLegacy && !option.isUnavailable)
      .map((option) => ({
        key: modelPickerModelKey(entry.instanceId, option.slug),
        modelId: option.slug,
        displayName: option.name,
        efforts: effortsBySlug.get(option.slug) ?? [],
      }));
  });
}

/** The Pareto line marks for the user's connected models, keyed by `modelPickerModelKey`. */
export function useParetoPicks(
  environmentId: EnvironmentId | null,
  instanceEntries: ReadonlyArray<ProviderInstanceEntry>,
  modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>,
): ParetoPicks {
  const catalog = useEnvironmentQuery(
    environmentId ? serverEnvironment.modelBenchmarkCatalog({ environmentId, input: {} }) : null,
  ).data;
  // The age check needs the hour only, so the marks are not worked out again every minute.
  const hour = useNowMinute().slice(0, 13);
  if (!catalog) return NO_PARETO_PICKS;
  return paretoPicks(
    catalog,
    connectedValueModels(instanceEntries, modelOptionsByInstance),
    Date.parse(`${hour}:00:00Z`),
  );
}
