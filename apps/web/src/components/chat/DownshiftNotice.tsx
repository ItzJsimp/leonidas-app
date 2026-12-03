import type { ProviderInstanceId, ServerProviderModel } from "@t3tools/contracts";
import { memo, useState } from "react";

import { cheapModelsFor, suggestDownshift } from "../../lib/downshift";
import type { ModelTraits } from "../../modelTraits";
import { useThreadShell } from "../../state/entities";
import { Button } from "../ui/button";
import {
  hasTraitPersistenceTarget,
  type TraitsPersistence,
  useModelTraitChangeHandler,
} from "./TraitsPicker";

interface DownshiftExtras {
  /** Scopes the dismissal and the switch-back to one chat. */
  readonly chatKey: string;
  readonly attachmentCount: number;
  /** Tokens already in the chat. Null when unknown. */
  readonly contextTokens: number | null;
  /** Switches the composer to another model of the same account. */
  readonly onSwitchModel: (slug: string) => void;
}

type DownshiftNoticeProps = {
  traits: ModelTraits;
  instanceId?: ProviderInstanceId;
  models: ReadonlyArray<ServerProviderModel>;
  model: string | null | undefined;
  prompt: string;
  onPromptChange: (prompt: string) => void;
} & TraitsPersistence &
  DownshiftExtras;

type Applied = {
  readonly chatKey: string;
  readonly at: number;
  readonly from:
    | { readonly kind: "effort"; readonly id: string; readonly label: string }
    | { readonly kind: "model"; readonly slug: string; readonly name: string };
  readonly toLabel: string;
};

/**
 * One line above the composer. For a small task on a costly setting it offers a cheaper one:
 * a lower effort first, then a cheaper model. After you take it, a failed reply offers the
 * way back with one click. It never changes a setting on its own.
 */
export const DownshiftNotice = memo(function DownshiftNotice(props: DownshiftNoticeProps) {
  const { traits, chatKey, attachmentCount, contextTokens, onSwitchModel, models, model, prompt } =
    props;
  const onTraitChange = useModelTraitChangeHandler(props);
  const [dismissedChat, setDismissedChat] = useState<string | null>(null);
  const [applied, setApplied] = useState<Applied | null>(null);
  const latestRun = useThreadShell(props.threadRef ?? null)?.latestRun;

  if (!hasTraitPersistenceTarget(props)) {
    return null;
  }

  const effort = traits.slots.effort;
  const effortOptions = (effort?.options ?? []).filter(
    (option) => !effort?.promptInjectedValues?.includes(option.id),
  );
  const currentEffortId = traits.currentEffortId;
  const labelOf = (id: string | null) => effortOptions.find((option) => option.id === id)?.label;

  const mine = applied?.chatKey === chatKey ? applied : null;
  const failedAfterSwitch =
    mine !== null &&
    latestRun?.status === "failed" &&
    Date.parse(latestRun.completedAt ?? latestRun.requestedAt ?? "") >= mine.at;

  const suggestion =
    dismissedChat === chatKey || traits.modelIsUnavailable || traits.ultrathink.promptControlled
      ? null
      : suggestDownshift({
          prompt,
          attachmentCount,
          contextTokens,
          currentEffortId,
          effortOptions,
          cheapModels: cheapModelsFor(models, model ?? ""),
        });

  if (mine && failedAfterSwitch) {
    return (
      <Notice
        text={`That reply failed on ${mine.toLabel}.`}
        action={`Switch back to ${mine.from.kind === "effort" ? `${mine.from.label} effort` : mine.from.name}`}
        onAction={() => {
          if (mine.from.kind === "effort" && effort) {
            onTraitChange({ kind: "select", descriptorId: effort.id, value: mine.from.id });
          }
          if (mine.from.kind === "model") onSwitchModel(mine.from.slug);
          setApplied(null);
        }}
        onDismiss={() => setApplied(null)}
      />
    );
  }
  if (!suggestion) return null;

  if (suggestion.kind === "effort" && effort && currentEffortId !== null) {
    return (
      <Notice
        text={`Small task? ${suggestion.label} effort costs less and may be enough.`}
        action={`Use ${suggestion.label}`}
        onAction={() => {
          setApplied({
            chatKey,
            at: Date.now(),
            from: {
              kind: "effort",
              id: currentEffortId,
              label: labelOf(currentEffortId) ?? currentEffortId,
            },
            toLabel: `${suggestion.label} effort`,
          });
          setDismissedChat(chatKey);
          onTraitChange({ kind: "select", descriptorId: effort.id, value: suggestion.optionId });
        }}
        onDismiss={() => setDismissedChat(chatKey)}
      />
    );
  }
  if (suggestion.kind === "model") {
    const currentName = models.find((entry) => entry.slug === model)?.name ?? model ?? "";
    return (
      <Notice
        text={`Small task? ${suggestion.name} costs less and may be enough.`}
        action={`Switch to ${suggestion.name}`}
        onAction={() => {
          setApplied({
            chatKey,
            at: Date.now(),
            from: { kind: "model", slug: model ?? "", name: currentName },
            toLabel: suggestion.name,
          });
          setDismissedChat(chatKey);
          onSwitchModel(suggestion.slug);
        }}
        onDismiss={() => setDismissedChat(chatKey)}
      />
    );
  }
  return null;
});

function Notice(props: {
  readonly text: string;
  readonly action: string;
  readonly onAction: () => void;
  readonly onDismiss: () => void;
}) {
  return (
    <div
      className="flex items-center justify-between gap-2 px-2 py-1 text-xs text-muted-foreground"
      role="status"
      data-downshift-notice="true"
    >
      <span>{props.text}</span>
      <span className="flex shrink-0 items-center gap-1">
        <Button size="xs" variant="ghost" onClick={props.onAction}>
          {props.action}
        </Button>
        <Button size="xs" variant="ghost" onClick={props.onDismiss}>
          Dismiss
        </Button>
      </span>
    </div>
  );
}
