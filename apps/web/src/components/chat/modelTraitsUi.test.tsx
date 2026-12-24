import {
  ProviderDriverKind,
  type ProviderOptionDescriptor,
  type ProviderOptionSelection,
  type ServerProviderModel,
} from "@t3tools/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { DraftId } from "../../composerDraftStore";
import { resolveModelTraits } from "../../modelTraits";
import { DownshiftNotice } from "./DownshiftNotice";
import { PickerReasoningColumn } from "./PickerReasoningColumn";

const PROVIDER = ProviderDriverKind.make("codex");
const MODEL = "test-model";

function selectDescriptor(
  id: string,
  options: ReadonlyArray<{ id: string; label: string; isDefault?: boolean }>,
  promptInjectedValues?: ReadonlyArray<string>,
): Extract<ProviderOptionDescriptor, { type: "select" }> {
  const defaultId = options.find((option) => option.isDefault)?.id;
  return {
    id,
    label: id,
    type: "select",
    options: [...options],
    ...(defaultId ? { currentValue: defaultId } : {}),
    ...(promptInjectedValues && promptInjectedValues.length > 0
      ? { promptInjectedValues: [...promptInjectedValues] }
      : {}),
  };
}

function modelWith(
  descriptors: ReadonlyArray<ProviderOptionDescriptor>,
): ReadonlyArray<ServerProviderModel> {
  return [
    { slug: MODEL, name: MODEL, isCustom: false, capabilities: { optionDescriptors: descriptors } },
  ];
}

function selections(
  ...entries: Array<[string, string | boolean]>
): ReadonlyArray<ProviderOptionSelection> {
  return entries.map(([id, value]) => ({ id, value }));
}

describe("PickerReasoningColumn", () => {
  it("renders nothing when no persistence target is provided", () => {
    const models = modelWith([
      selectDescriptor("effort", [
        { id: "low", label: "Low" },
        { id: "high", label: "High", isDefault: true },
      ]),
    ]);
    const traits = resolveModelTraits({
      provider: PROVIDER,
      model: MODEL,
      models,
      modelOptions: undefined,
      defaultReasoningEffort: null,
      planModeEnabled: true,
    });

    expect(
      renderToStaticMarkup(
        <PickerReasoningColumn
          traits={traits}
          model={MODEL}
          modelName={MODEL}
          onPromptChange={() => {}}
        />,
      ),
    ).toBe("");
  });

  it("marks only the best effort effort level", () => {
    const traits = resolveModelTraits({
      provider: PROVIDER,
      model: MODEL,
      models: modelWith([
        selectDescriptor("effort", [
          { id: "low", label: "Low" },
          { id: "high", label: "High", isDefault: true },
        ]),
      ]),
      modelOptions: undefined,
      defaultReasoningEffort: null,
      planModeEnabled: true,
    });
    const markup = (bestEffort?: string) =>
      renderToStaticMarkup(
        <PickerReasoningColumn
          traits={traits}
          model={MODEL}
          modelName={MODEL}
          onPromptChange={() => {}}
          draftId={DraftId.make("reasoning-column")}
          {...(bestEffort ? { bestEffort } : {})}
        />,
      );
    expect(markup()).not.toContain("Best effort");
    expect(markup("low").match(/Best effort/g)).toHaveLength(1);
  });

  it("hides prompt-injected Ultrathink and renders pickable effort levels", () => {
    const models = modelWith([
      selectDescriptor(
        "effort",
        [
          { id: "low", label: "Low" },
          { id: "high", label: "High", isDefault: true },
          { id: "ultrathink", label: "Ultrathink" },
        ],
        ["ultrathink"],
      ),
    ]);
    const traits = resolveModelTraits({
      provider: PROVIDER,
      model: MODEL,
      models,
      modelOptions: undefined,
      defaultReasoningEffort: null,
      planModeEnabled: true,
    });

    const markup = renderToStaticMarkup(
      <PickerReasoningColumn
        traits={traits}
        model={MODEL}
        modelName={MODEL}
        onPromptChange={() => {}}
        draftId={DraftId.make("reasoning-column")}
      />,
    );
    expect(markup).toContain('role="radiogroup"');
    expect(markup).toContain("Low");
    expect(markup).toContain("High");
    expect(markup).toContain('aria-checked="true"');
    expect(markup).not.toContain("Ultrathink");
  });
});

describe("DownshiftNotice", () => {
  const effortModel = modelWith([
    selectDescriptor("effort", [
      { id: "low", label: "Low" },
      { id: "medium", label: "Medium" },
      { id: "high", label: "High", isDefault: true },
      { id: "xhigh", label: "Extra High" },
    ]),
  ]);
  const haiku: ServerProviderModel = {
    slug: "claude-haiku-5-5",
    name: "Claude Haiku 5.5",
    isCustom: false,
    capabilities: { optionDescriptors: [] },
  };

  function renderNotice(
    prompt: string,
    effort: string,
    models: ReadonlyArray<ServerProviderModel> = effortModel,
    withTarget = true,
  ) {
    const traits = resolveModelTraits({
      provider: PROVIDER,
      model: MODEL,
      models,
      modelOptions: selections(["effort", effort]),
      prompt,
      defaultReasoningEffort: null,
      planModeEnabled: true,
    });
    return renderToStaticMarkup(
      <DownshiftNotice
        traits={traits}
        models={models}
        model={MODEL}
        prompt={prompt}
        onPromptChange={() => {}}
        {...(withTarget ? { draftId: DraftId.make("downshift-draft") } : {})}
        chatKey="downshift-chat"
        attachmentCount={0}
        contextTokens={3_000}
        onSwitchModel={() => {}}
      />,
    );
  }

  it("offers a lower effort on the same model for a small task", () => {
    const markup = renderNotice("Fix the typo in the README heading", "xhigh");
    expect(markup).toContain("Small task? Low effort costs less and may be enough.");
    expect(markup).toContain("Use Low");
    expect(markup).toContain("Dismiss");
  });

  it("offers a cheaper model when the effort is already light", () => {
    const markup = renderNotice("Fix the typo in the README heading", "medium", [
      ...effortModel,
      haiku,
    ]);
    expect(markup).toContain("Small task? Claude Haiku 5.5 costs less and may be enough.");
    expect(markup).toContain("Switch to Claude Haiku 5.5");
  });

  it("says nothing for a large task, an empty prompt, a light setting, or missing target", () => {
    expect(renderNotice("Refactor the whole auth module", "xhigh")).toBe("");
    expect(renderNotice("", "xhigh")).toBe("");
    expect(renderNotice("Fix the typo in the README heading", "low")).toBe("");
    expect(renderNotice("Fix the typo in the README heading", "xhigh", effortModel, false)).toBe(
      "",
    );
  });
});
