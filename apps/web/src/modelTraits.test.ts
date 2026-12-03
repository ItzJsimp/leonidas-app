import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ProviderOptionDescriptor,
  type ProviderOptionSelection,
  type ServerProviderModel,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";
import { applyModelTraitChange, type ModelTraitsInput, resolveModelTraits } from "./modelTraits";

const CODEX = ProviderDriverKind.make("codex");
const CLAUDE = ProviderDriverKind.make("claudeAgent");
const CURSOR = ProviderDriverKind.make("cursor");
const OPENCODE = ProviderDriverKind.make("opencode");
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
    ...(promptInjectedValues?.length ? { promptInjectedValues: [...promptInjectedValues] } : {}),
  };
}

function booleanDescriptor(
  id: string,
  currentValue?: boolean,
  label = id,
): Extract<ProviderOptionDescriptor, { type: "boolean" }> {
  return {
    id,
    label,
    type: "boolean",
    ...(typeof currentValue === "boolean" ? { currentValue } : {}),
  };
}

function serviceTierDescriptor(): Extract<ProviderOptionDescriptor, { type: "select" }> {
  return selectDescriptor("serviceTier", [
    { id: "default", label: "Standard", isDefault: true },
    { id: "priority", label: "Fast" },
    { id: "ultrafast", label: "Ultrafast" },
    { id: "flex", label: "Flex" },
  ]);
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

function resolve(
  descriptors: ReadonlyArray<ProviderOptionDescriptor>,
  overrides: Partial<ModelTraitsInput> = {},
) {
  return resolveModelTraits({
    provider: CODEX,
    model: MODEL,
    models: modelWith(descriptors),
    modelOptions: undefined,
    defaultReasoningEffort: null,
    planModeEnabled: true,
    ...overrides,
  });
}

describe("resolveModelTraits", () => {
  it("uses descriptor defaults for display without dispatching them as overrides", () => {
    const traits = resolve([
      selectDescriptor("effort", [
        { id: "low", label: "Low" },
        { id: "high", label: "High", isDefault: true },
      ]),
    ]);

    expect(traits.provider).toBe(CODEX);
    expect(traits.promptEffort).toBe("high");
    expect(traits.modelOptionsForDispatch).toBeUndefined();
    expect(traits.effortLabel).toBe("High");
    expect(traits.triggerLabel).toBe("High");
    expect(traits.speedIcon).toBeUndefined();
    expect(traits.ultrathink).toEqual({
      active: false,
      promptControlled: false,
      inBodyText: false,
    });
    expect(traits.hasAnyControls).toBe(true);
    expect(traits.modelIsUnavailable).toBe(false);
  });

  it("applies defaultReasoningEffort only when unpicked and offered by the model", () => {
    const descriptors = [
      selectDescriptor("effort", [
        { id: "low", label: "Low" },
        { id: "high", label: "High", isDefault: true },
      ]),
    ];

    const applied = resolve(descriptors, { defaultReasoningEffort: "low" });
    expect(applied.promptEffort).toBe("low");
    expect(applied.effortLabel).toBe("Low");
    expect(applied.modelOptionsForDispatch).toEqual(selections(["effort", "low"]));

    const explicitWins = resolve(descriptors, {
      modelOptions: selections(["effort", "high"]),
      defaultReasoningEffort: "low",
    });
    expect(explicitWins.promptEffort).toBe("high");
    expect(explicitWins.modelOptionsForDispatch).toEqual(selections(["effort", "high"]));

    const unsupported = resolve(descriptors, { defaultReasoningEffort: "medium" });
    expect(unsupported.promptEffort).toBe("high");
    expect(unsupported.modelOptionsForDispatch).toBeUndefined();
  });

  it("honors defaultReasoningEffort across reasoning descriptor ids including reasoning_effort", () => {
    const traits = resolve(
      [
        selectDescriptor("reasoning_effort", [
          { id: "low", label: "Low" },
          { id: "high", label: "High", isDefault: true },
        ]),
      ],
      { provider: CURSOR, defaultReasoningEffort: "low" },
    );

    expect(traits.promptEffort).toBe("low");
    expect(traits.modelOptionsForDispatch).toEqual(selections(["reasoning_effort", "low"]));
  });

  it("lets selections override defaults, propagates them, and sets speedIcon only while fast is on", () => {
    const descriptors = [
      selectDescriptor("effort", [
        { id: "low", label: "Low" },
        { id: "high", label: "High", isDefault: true },
      ]),
      booleanDescriptor("fastMode"),
    ];

    const fastOn = resolve(descriptors, {
      modelOptions: selections(["effort", "low"], ["fastMode", true]),
    });
    expect(fastOn.promptEffort).toBe("low");
    expect(fastOn.modelOptionsForDispatch).toEqual(
      selections(["effort", "low"], ["fastMode", true]),
    );
    expect(fastOn.speedIcon).toBe("fast");
    expect(fastOn.effortLabel).toBe("Low");

    const fastOff = resolve([booleanDescriptor("fastMode")], {
      provider: CLAUDE,
      modelOptions: selections(["fastMode", false]),
    });
    expect(fastOff).not.toHaveProperty("speedIcon");
    expect(resolve([booleanDescriptor("fastMode")], { provider: CLAUDE })).not.toHaveProperty(
      "speedIcon",
    );
  });

  it("preserves selections matching defaults and drops undeclared descriptors", () => {
    const matching = resolve(
      [
        selectDescriptor("effort", [{ id: "high", label: "High", isDefault: true }]),
        booleanDescriptor("fastMode"),
      ],
      { modelOptions: selections(["effort", "high"], ["fastMode", false]) },
    );
    expect(matching.modelOptionsForDispatch).toEqual(
      selections(["effort", "high"], ["fastMode", false]),
    );

    const undeclared = resolve([booleanDescriptor("thinking")], {
      modelOptions: selections(["effort", "max"], ["thinking", false]),
    });
    expect(undeclared.promptEffort).toBeNull();
    expect(undeclared.modelOptionsForDispatch).toEqual(selections(["thinking", false]));

    const empty = resolve([], { modelOptions: selections(["anything", "value"]) });
    expect(empty.promptEffort).toBeNull();
    expect(empty.modelOptionsForDispatch).toBeUndefined();
    expect(empty.hasAnyControls).toBe(false);
  });

  it("derives promptEffort from the first select and drops the plan agent when plan mode is off", () => {
    const multi = resolve(
      [
        selectDescriptor("effort", [{ id: "high", label: "High", isDefault: true }]),
        selectDescriptor("contextWindow", [
          { id: "200k", label: "200k", isDefault: true },
          { id: "1m", label: "1M" },
        ]),
        selectDescriptor("agent", [
          { id: "build", label: "Build", isDefault: true },
          { id: "plan", label: "Plan" },
        ]),
      ],
      { modelOptions: selections(["agent", "plan"]) },
    );
    expect(multi.promptEffort).toBe("high");
    expect(multi.modelOptionsForDispatch).toEqual(selections(["agent", "plan"]));

    const fallbackToBuild = resolve(
      [
        selectDescriptor("agent", [
          { id: "build", label: "Build", isDefault: true },
          { id: "plan", label: "Plan" },
        ]),
      ],
      { modelOptions: selections(["agent", "plan"]), planModeEnabled: false },
    );
    expect(fallbackToBuild.modelOptionsForDispatch).toEqual(selections(["agent", "build"]));

    const planOnly = resolve(
      [selectDescriptor("agent", [{ id: "plan", label: "Plan", isDefault: true }])],
      { modelOptions: selections(["agent", "plan"]), planModeEnabled: false },
    );
    expect(planOnly.promptEffort).toBeNull();
    expect(planOnly.modelOptionsForDispatch).toBeUndefined();

    const fallbackUnpicked = resolve(
      [
        selectDescriptor("agent", [
          { id: "plan", label: "Plan", isDefault: true },
          { id: "research", label: "Research" },
        ]),
      ],
      { planModeEnabled: false },
    );
    expect(fallbackUnpicked.modelOptionsForDispatch).toBeUndefined();
  });

  it("preserves explicit options and synthetic descriptors for unavailable OpenCode models", () => {
    const unavailable = resolve([], {
      provider: OPENCODE,
      model: "opencode/kimi-k3",
      models: [
        { slug: "opencode/big-pickle", name: "Big Pickle", isCustom: false, capabilities: {} },
      ],
      modelOptions: selections(["variant", "max"], ["agent", "build"], ["fastMode", true]),
      planModeEnabled: false,
    });
    expect(unavailable.modelIsUnavailable).toBe(true);
    expect(unavailable.hasAnyControls).toBe(true);
    expect(unavailable.modelOptionsForDispatch).toEqual(
      selections(["variant", "max"], ["agent", "build"], ["fastMode", true]),
    );
    expect(unavailable.descriptors).toEqual([
      {
        id: "variant",
        label: "Reasoning",
        type: "select",
        options: [{ id: "max", label: "max" }],
        currentValue: "max",
      },
      {
        id: "agent",
        label: "AI mode",
        type: "select",
        options: [{ id: "build", label: "build" }],
        currentValue: "build",
      },
      { id: "fastMode", label: "Fast Mode", type: "boolean", currentValue: true },
    ]);

    const dropsPlan = resolve([], {
      provider: OPENCODE,
      model: "opencode/kimi-k3",
      models: [],
      modelOptions: selections(["variant", "max"], ["agent", "plan"]),
      planModeEnabled: false,
    });
    expect(dropsPlan.modelOptionsForDispatch).toEqual(selections(["variant", "max"]));
  });

  it.each(["codex", "claudeAgent", "cursor", "grok"])(
    "does not preserve unknown options for a missing %s model",
    (provider) => {
      const traits = resolve([], {
        provider: ProviderDriverKind.make(provider),
        model: "missing-model",
        modelOptions: selections(["unknown", "value"]),
      });
      expect(traits.modelOptionsForDispatch).toBeUndefined();
      expect(traits.modelIsUnavailable).toBe(false);
    },
  );

  it("validates options for a known model selected through a legacy alias", () => {
    const traits = resolve([], {
      provider: CLAUDE,
      model: "legacy-test-model",
      models: [
        {
          slug: "test-model",
          name: "Test Model",
          aliases: ["legacy-test-model"],
          isCustom: false,
          capabilities: {
            optionDescriptors: [
              selectDescriptor("effort", [
                { id: "low", label: "Low" },
                { id: "high", label: "High", isDefault: true },
              ]),
            ],
          },
        },
      ],
      modelOptions: selections(["effort", "low"], ["unknown", "value"]),
      planModeEnabled: false,
    });
    expect(traits.modelOptionsForDispatch).toEqual(selections(["effort", "low"]));
  });

  it("detects ultrathink prefix vs body text, effort fallback labels, and non-effort selects", () => {
    const ultrathinkDescriptors = [
      selectDescriptor(
        "effort",
        [
          { id: "medium", label: "Medium" },
          { id: "high", label: "High", isDefault: true },
          { id: "ultrathink", label: "Ultrathink" },
        ],
        ["ultrathink"],
      ),
    ];

    const prefix = resolve(ultrathinkDescriptors, {
      provider: CLAUDE,
      prompt: "Ultrathink:\nInvestigate this failure",
      modelOptions: selections(["effort", "medium"]),
    });
    expect(prefix.promptEffort).toBe("medium");
    expect(prefix.effortLabel).toBe("Ultrathink");
    expect(prefix.ultrathink).toEqual({ active: true, promptControlled: true, inBodyText: false });
    expect(prefix.currentSelectValues["effort"]).toBe("ultrathink");

    const body = resolve(ultrathinkDescriptors, {
      provider: CLAUDE,
      prompt: "Please ultrathink about this bug",
      modelOptions: selections(["effort", "medium"]),
    });
    expect(body.ultrathink).toEqual({ active: true, promptControlled: true, inBodyText: true });

    const unsupported = resolve(
      [selectDescriptor("effort", [{ id: "high", label: "High", isDefault: true }])],
      { prompt: "Ultrathink:\nInvestigate this failure" },
    );
    expect(unsupported.ultrathink.active).toBe(false);
    expect(unsupported.effortLabel).toBe("High");

    const fallbackEffort = resolve(
      [
        selectDescriptor("effort", [
          { id: "low", label: "Low" },
          { id: "medium", label: "Medium", isDefault: true },
          { id: "xhigh", label: "Extra High" },
        ]),
      ],
      { modelOptions: selections(["effort", "max"]) },
    );
    expect(fallbackEffort.effortLabel).toBe("Medium");

    const nonEffort = resolve([
      selectDescriptor("agent", [
        { id: "build", label: "Build", isDefault: true },
        { id: "plan", label: "Plan" },
      ]),
    ]);
    expect(nonEffort.effortLabel).toBeUndefined();
  });

  it("defaults fastMode to false when the provider reports true without user selection", () => {
    const descriptors = [booleanDescriptor("fastMode", true)];

    const implicitOff = resolve(descriptors, { provider: CURSOR });
    expect(implicitOff.modelOptionsForDispatch).toEqual(selections(["fastMode", false]));
    expect(implicitOff.currentBooleanValues["fastMode"]).toBe(false);
    expect(implicitOff.triggerLabel).toBe("Normal");

    const explicitOn = resolve(descriptors, {
      provider: CURSOR,
      modelOptions: selections(["fastMode", true]),
    });
    expect(explicitOn.modelOptionsForDispatch).toEqual(selections(["fastMode", true]));
    expect(explicitOn.triggerLabel).toBe("Fast");

    const explicitOff = resolve(descriptors, {
      provider: CURSOR,
      modelOptions: selections(["fastMode", false]),
    });
    expect(explicitOff.modelOptionsForDispatch).toEqual(selections(["fastMode", false]));
    expect(explicitOff.triggerLabel).toBe("Normal");
  });

  describe("triggerLabel formatting", () => {
    const effort = selectDescriptor("reasoningEffort", [
      { id: "high", label: "High", isDefault: true },
      { id: "max", label: "Max" },
    ]);
    const contextWindow = selectDescriptor("contextWindow", [
      { id: "200k", label: "200k" },
      { id: "1m", label: "1M", isDefault: true },
    ]);
    const labelFor = (
      descriptors: ReadonlyArray<ProviderOptionDescriptor>,
      overrides: Partial<ModelTraitsInput> = {},
    ) => resolve(descriptors, overrides).triggerLabel;

    it("omits fast mode when off and pairs it with reasoning before context window", () => {
      expect(
        labelFor([effort, booleanDescriptor("fastMode"), contextWindow], {
          modelOptions: selections(["fastMode", false]),
        }),
      ).toBe("High · 1M");
      expect(
        labelFor([effort, booleanDescriptor("fastMode"), contextWindow], {
          modelOptions: selections(["fastMode", true]),
        }),
      ).toBe("High Fast · 1M");
      expect(
        labelFor([effort, contextWindow, booleanDescriptor("fastMode")], {
          modelOptions: selections(["fastMode", true]),
        }),
      ).toBe("High Fast · 1M");
    });

    it.each(["reasoningEffort", "reasoning", "effort", "variant", "thinking"])(
      "pairs Fast and Ultrafast with %s even when another select comes first",
      (id) => {
        const profile = selectDescriptor("profile", [
          { id: "balanced", label: "Balanced", isDefault: true },
        ]);
        expect(
          labelFor([profile, contextWindow, { ...effort, id }, booleanDescriptor("fastMode")], {
            modelOptions: selections(["fastMode", true]),
          }),
        ).toBe("Balanced · 1M · High Fast");
        expect(
          labelFor([profile, contextWindow, { ...effort, id }, serviceTierDescriptor()], {
            modelOptions: selections(["serviceTier", "priority"]),
          }),
        ).toBe("Balanced · 1M · High Fast");
        expect(
          labelFor([contextWindow, { ...effort, id }, serviceTierDescriptor()], {
            modelOptions: selections(["serviceTier", "ultrafast"]),
          }),
        ).toBe("1M · High Ultrafast");
      },
    );

    it("pairs Cursor Fast with reasoning_effort and keeps thinking booleans separate", () => {
      expect(
        labelFor(
          [
            contextWindow,
            { ...effort, id: "reasoning_effort" },
            booleanDescriptor("fastMode"),
            booleanDescriptor("thinking", true, "Thinking"),
          ],
          { provider: CURSOR, modelOptions: selections(["fastMode", true], ["thinking", true]) },
        ),
      ).toBe("1M · High Fast · Thinking On");
      expect(
        labelFor([booleanDescriptor("thinking", true, "Thinking"), booleanDescriptor("fastMode")], {
          modelOptions: selections(["thinking", true], ["fastMode", true]),
        }),
      ).toBe("Thinking On · Fast");
      expect(
        labelFor([contextWindow, booleanDescriptor("fastMode")], {
          modelOptions: selections(["fastMode", true]),
        }),
      ).toBe("1M · Fast");
    });

    it("handles Codex serviceTier states and ultrathink with Fast", () => {
      expect(labelFor([effort, serviceTierDescriptor()])).toBe("High");
      expect(
        labelFor([effort, serviceTierDescriptor()], {
          modelOptions: selections(["serviceTier", "priority"]),
        }),
      ).toBe("High Fast");
      expect(
        labelFor([effort, serviceTierDescriptor()], {
          modelOptions: selections(["serviceTier", "ultrafast"]),
        }),
      ).toBe("High Ultrafast");
      expect(
        labelFor([effort, serviceTierDescriptor()], {
          modelOptions: selections(["serviceTier", "flex"]),
        }),
      ).toBe("High · Flex");
      expect(labelFor([serviceTierDescriptor()])).toBe("Standard");
      expect(
        labelFor([serviceTierDescriptor()], {
          modelOptions: selections(["serviceTier", "ultrafast"]),
        }),
      ).toBe("Ultrafast");

      const nonSpeedTier = selectDescriptor("serviceTier", [
        { id: "default", label: "Standard", isDefault: true },
        { id: "flex", label: "Flex" },
      ]);
      expect(labelFor([effort, nonSpeedTier])).toBe("High · Standard");
      expect(labelFor([nonSpeedTier])).toBe("Standard");

      expect(
        labelFor(
          [
            selectDescriptor(
              "reasoningEffort",
              [
                { id: "high", label: "High", isDefault: true },
                { id: "ultrathink", label: "Ultrathink" },
              ],
              ["ultrathink"],
            ),
            booleanDescriptor("fastMode"),
          ],
          { modelOptions: selections(["fastMode", true]), prompt: "Ultrathink:\nSolve this" },
        ),
      ).toBe("Ultrathink Fast");
    });

    it("shows Unknown for OpenCode variant until a matching provider report provides Default", () => {
      const instanceId = ProviderInstanceId.make("opencode");
      const models: ReadonlyArray<ServerProviderModel> = [
        {
          slug: "ling",
          name: "Ling",
          isCustom: false,
          capabilities: {
            optionDescriptors: [
              selectDescriptor("variant", [
                { id: "none", label: "None" },
                { id: "thinking", label: "Thinking" },
              ]),
            ],
          },
        },
      ];

      expect(
        resolve([], { provider: OPENCODE, instanceId, model: "ling", models, modelOptions: [] })
          .triggerLabel,
      ).toBe("Unknown");

      expect(
        resolve([], {
          provider: OPENCODE,
          instanceId,
          model: "ling",
          models,
          modelOptions: [],
          reportedModelSelection: {
            instanceId,
            model: "ling",
            options: [{ id: "variant", value: "default" }],
          },
        }).triggerLabel,
      ).toBe("Default");
    });
  });
});

describe("applyModelTraitChange", () => {
  const descriptors = [
    selectDescriptor(
      "effort",
      [
        { id: "low", label: "Low" },
        { id: "high", label: "High", isDefault: true },
        { id: "ultrathink", label: "Ultrathink" },
      ],
      ["ultrathink"],
    ),
    selectDescriptor("contextWindow", [
      { id: "200k", label: "200k", isDefault: true },
      { id: "1m", label: "1M" },
    ]),
    booleanDescriptor("fastMode"),
  ];

  it("updates select options and toggles booleans", () => {
    const traits = resolve(descriptors, { provider: CLAUDE });
    expect(
      applyModelTraitChange(traits, { kind: "select", descriptorId: "effort", value: "low" }),
    ).toEqual({
      modelOptions: {
        value: [
          { id: "effort", value: "low" },
          { id: "contextWindow", value: "200k" },
          { id: "fastMode", value: false },
        ],
      },
    });
    expect(
      applyModelTraitChange(traits, { kind: "boolean", descriptorId: "fastMode", value: true }),
    ).toEqual({
      modelOptions: {
        value: [
          { id: "effort", value: "high" },
          { id: "contextWindow", value: "200k" },
          { id: "fastMode", value: true },
        ],
      },
    });
  });

  it("injects and strips the Ultrathink prompt prefix and blocks primary edits when ultrathink is in body text", () => {
    expect(
      applyModelTraitChange(resolve(descriptors, { provider: CLAUDE, prompt: "" }), {
        kind: "select",
        descriptorId: "effort",
        value: "ultrathink",
      }),
    ).toEqual({ prompt: "Ultrathink:\n" });

    expect(
      applyModelTraitChange(
        resolve(descriptors, { provider: CLAUDE, prompt: "Investigate race condition" }),
        { kind: "select", descriptorId: "effort", value: "ultrathink" },
      ),
    ).toEqual({ prompt: "Ultrathink:\nInvestigate race condition" });

    expect(
      applyModelTraitChange(
        resolve(descriptors, {
          provider: CLAUDE,
          prompt: "Ultrathink:\nInvestigate race condition",
        }),
        { kind: "select", descriptorId: "effort", value: "low" },
      ),
    ).toEqual({
      prompt: "Investigate race condition",
      modelOptions: {
        value: [
          { id: "effort", value: "low" },
          { id: "contextWindow", value: "200k" },
          { id: "fastMode", value: false },
        ],
      },
    });

    const bodyTraits = resolve(descriptors, {
      provider: CLAUDE,
      prompt: "Please ultrathink about this",
    });
    expect(
      applyModelTraitChange(bodyTraits, { kind: "select", descriptorId: "effort", value: "low" }),
    ).toBeNull();
    expect(
      applyModelTraitChange(bodyTraits, {
        kind: "select",
        descriptorId: "contextWindow",
        value: "1m",
      }),
    ).toEqual({
      modelOptions: {
        value: [
          { id: "effort", value: "high" },
          { id: "contextWindow", value: "1m" },
          { id: "fastMode", value: false },
        ],
      },
    });
  });

  it("clears saved options on unavailable models and returns undefined when the last option clears", () => {
    const twoOptions = resolve([], {
      provider: OPENCODE,
      model: "opencode/kimi-k3",
      models: [],
      modelOptions: selections(["variant", "max"], ["agent", "build"]),
    });
    expect(applyModelTraitChange(twoOptions, { kind: "clear", descriptorId: "variant" })).toEqual({
      modelOptions: { value: [{ id: "agent", value: "build" }] },
    });

    const oneOption = resolve([], {
      provider: OPENCODE,
      model: "opencode/kimi-k3",
      models: [],
      modelOptions: selections(["variant", "max"]),
    });
    expect(applyModelTraitChange(oneOption, { kind: "clear", descriptorId: "variant" })).toEqual({
      modelOptions: { value: undefined },
    });
  });
});
