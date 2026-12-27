import type { EnvironmentId } from "@t3tools/contracts";
import {
  useEnvironmentModelPreferences,
  useUpdateEnvironmentModelPreferences,
} from "~/hooks/useSettings";
import type { ProviderInstanceEntry } from "../../providerInstances";
import { Button } from "../ui/button";

/** "Hide all" in settings leaves an account with nothing to list. Say so, and undo it here. */
export function HiddenModelsNotice(props: {
  environmentId: EnvironmentId | null;
  entry: ProviderInstanceEntry;
}) {
  const { instanceId, models } = props.entry;
  const { providerModelPreferences } = useEnvironmentModelPreferences(props.environmentId);
  const updateModelPreferences = useUpdateEnvironmentModelPreferences(props.environmentId);
  const hiddenSlugs = providerModelPreferences[instanceId]?.hiddenModels ?? [];
  const hiddenModels = models.filter(
    (model) => !model.isCustom && hiddenSlugs.includes(model.slug),
  );
  if (hiddenModels.length === 0) return null;

  return (
    <div className="flex shrink-0 items-center justify-between gap-2 px-3 py-2">
      <p className="text-sm text-muted-foreground">All models are hidden.</p>
      <Button
        size="xs"
        variant="outline"
        onClick={() =>
          void updateModelPreferences({
            setModelsHidden: hiddenModels.map((model) => ({
              provider: instanceId,
              model: model.slug,
              hidden: false,
            })),
          })
        }
      >
        Show models
      </Button>
    </div>
  );
}
