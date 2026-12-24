import type { ProviderInteractionMode, RuntimeMode } from "@t3tools/contracts";
import type { ProviderInstanceId } from "@t3tools/contracts";
import { BrainIcon, CircleUserRoundIcon, ListTodoIcon, PenLineIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import type { ModelTraits } from "../../modelTraits";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import { PHONE_ROW_CLASS, PhoneRowContent } from "./phoneSettingsRow";
import { runtimeModeConfig } from "./runtimeModeConfig";
import { type TraitsPersistence, useModelTraitChangeHandler } from "./TraitsPicker";

/** The model's main effort choice as buttons, so one tap sets it. */
export function PhoneEffortGrid(
  props: {
    readonly traits: ModelTraits;
    readonly instanceId: ProviderInstanceId;
    readonly model: string;
    readonly onPromptChange: (prompt: string) => void;
  } & TraitsPersistence,
) {
  const onChange = useModelTraitChangeHandler(props);
  const primaryId = props.traits.slots.primarySelect?.id;
  const descriptor = props.traits.selectDescriptors.find((entry) => entry.id === primaryId);
  if (!descriptor) return null;
  const selected = props.traits.currentSelectValues[descriptor.id];
  return (
    <fieldset className="px-3 pb-2">
      <legend className="flex h-10 items-center gap-3 text-sm text-foreground">
        <BrainIcon aria-hidden className="size-4.5 text-muted-foreground" />
        {descriptor.label}
      </legend>
      <div className="grid grid-cols-3 gap-2">
        {descriptor.options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={option.id === selected}
            disabled={props.traits.ultrathink.inBodyText}
            onClick={() =>
              onChange({ kind: "select", descriptorId: descriptor.id, value: option.id })
            }
            className={cn(
              "h-11 min-w-0 truncate rounded-lg border border-border px-2 text-left text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50",
              option.id === selected && "border-primary bg-primary/10",
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** The account comes with the model, so this row opens the model picker. */
export function PhoneAccountRow(props: { readonly account: string; readonly onOpen: () => void }) {
  return (
    <button type="button" className={PHONE_ROW_CLASS} onClick={props.onOpen}>
      <PhoneRowContent icon={CircleUserRoundIcon} label="Account" value={props.account} />
    </button>
  );
}

export function PhonePermissionRows(props: {
  readonly mode: RuntimeMode;
  readonly options: ReadonlyArray<{ readonly mode: RuntimeMode; readonly label: string }>;
  readonly onModeChange: (mode: RuntimeMode) => void;
  readonly interactionMode: ProviderInteractionMode;
  readonly showPlanToggle: boolean;
  readonly onTogglePlan: () => void;
}) {
  return (
    <>
      <Menu>
        <MenuTrigger render={<button type="button" className={PHONE_ROW_CLASS} />}>
          <PhoneRowContent
            icon={PenLineIcon}
            label="Permission"
            value={runtimeModeConfig[props.mode].label}
          />
        </MenuTrigger>
        <MenuPopup>
          <MenuRadioGroup
            value={props.mode}
            onValueChange={(value) => props.onModeChange(value as RuntimeMode)}
          >
            {props.options.map((option) => (
              <MenuRadioItem key={option.mode} value={option.mode} closeOnClick>
                {option.label}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
      {props.showPlanToggle ? (
        <button
          type="button"
          aria-pressed={props.interactionMode === "plan"}
          className={PHONE_ROW_CLASS}
          onClick={props.onTogglePlan}
        >
          <PhoneRowContent
            icon={ListTodoIcon}
            label="Plan mode"
            value={props.interactionMode === "plan" ? "On" : "Off"}
          />
        </button>
      ) : null}
    </>
  );
}
