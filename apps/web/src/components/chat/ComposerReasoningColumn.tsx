import type { EnvironmentId, ProviderInstanceId } from "@t3tools/contracts";
import type { ComponentProps } from "react";

import { useParetoPicks } from "../../hooks/useParetoPicks";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { modelPickerModelKey } from "./modelPickerKeys";
import { PickerReasoningColumn } from "./PickerReasoningColumn";
import type { ModelEsque } from "./providerIconUtils";

/** The effort column with its best effort mark. Mounted only while the picker is open, so typing never pays for it. */
export function ComposerReasoningColumn(
  props: Omit<ComponentProps<typeof PickerReasoningColumn>, "bestEffort"> & {
    environmentId: EnvironmentId;
    instanceEntries: ReadonlyArray<ProviderInstanceEntry>;
    modelOptionsByInstance: ReadonlyMap<ProviderInstanceId, ReadonlyArray<ModelEsque>>;
  },
) {
  const { environmentId, instanceEntries, modelOptionsByInstance, ...column } = props;
  const value = useParetoPicks(environmentId, instanceEntries, modelOptionsByInstance);
  const bestEffort =
    column.instanceId && column.model
      ? value.bestEffort.get(modelPickerModelKey(column.instanceId, column.model))
      : undefined;
  // The two halves of the props union (thread or draft target) survive the rest spread at run time only.
  const columnProps = column as ComponentProps<typeof PickerReasoningColumn>;
  return <PickerReasoningColumn {...columnProps} {...(bestEffort ? { bestEffort } : {})} />;
}
