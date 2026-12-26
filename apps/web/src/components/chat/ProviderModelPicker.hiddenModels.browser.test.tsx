import { ProviderDriverKind, ProviderInstanceId, type ServerProvider } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { ProviderModelPicker } from "./ProviderModelPicker";

const preferences = vi.hoisted(() => ({
  hiddenModels: [] as string[],
  save: vi.fn(async () => undefined),
}));

vi.mock(import("~/hooks/useSettings"), async (original) => ({
  ...(await original()),
  useEnvironmentModelPreferences: () => ({
    favorites: [],
    providerModelPreferences: {
      [ProviderInstanceId.make("claudeAgent")]: {
        hiddenModels: preferences.hiddenModels,
        modelOrder: [],
      },
    },
  }),
  useUpdateEnvironmentModelPreferences: () => preferences.save,
}));

const provider: ServerProvider = {
  instanceId: ProviderInstanceId.make("claudeAgent"),
  driver: ProviderDriverKind.make("claudeAgent"),
  enabled: true,
  installed: true,
  version: null,
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-26T00:00:00.000Z",
  models: [
    { slug: "claude-opus-5-6", name: "Claude Opus 5.6", isCustom: false, capabilities: null },
    { slug: "claude-sonnet-5-6", name: "Claude Sonnet 5.6", isCustom: false, capabilities: null },
  ],
  slashCommands: [],
  skills: [],
};
const entry = deriveProviderInstanceEntries([provider])[0]!;

function renderPicker(hiddenModels: string[]) {
  preferences.hiddenModels = hiddenModels;
  preferences.save.mockClear();
  return render(
    <ProviderModelPicker
      environmentId={null}
      activeInstanceId={entry.instanceId}
      model="claude-opus-5-6"
      lockedProvider={null}
      instanceEntries={[entry]}
      modelOptionsByInstance={new Map([[entry.instanceId, []]])}
      onInstanceModelChange={() => {}}
    />,
  );
}

async function openAccount() {
  await userEvent.click(document.querySelector("button")!);
  await userEvent.click(page.getByRole("button", { name: entry.displayName, exact: true }));
}

describe("ProviderModelPicker with no visible models", () => {
  it("keeps the model's name on the button", async () => {
    await using screen = await renderPicker(["claude-opus-5-6", "claude-sonnet-5-6"]);
    const label = screen.container.querySelector("button")?.textContent ?? "";
    expect(label).toContain("Claude Opus 5.6");
    expect(label).not.toContain("claude-opus-5-6");
  });

  it("says the models are hidden and shows them again", async () => {
    await using _screen = await renderPicker(["claude-opus-5-6", "claude-sonnet-5-6"]);
    await openAccount();
    await expect.element(page.getByText("All models are hidden.")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Show models" }));

    expect(preferences.save).toHaveBeenCalledExactlyOnceWith({
      setModelsHidden: [
        { provider: entry.instanceId, model: "claude-opus-5-6", hidden: false },
        { provider: entry.instanceId, model: "claude-sonnet-5-6", hidden: false },
      ],
    });
  });

  it("does not blame hidden models when nothing is hidden", async () => {
    await using _screen = await renderPicker([]);
    await openAccount();
    await expect.element(page.getByPlaceholder("Search models...")).toBeVisible();
    await expect.element(page.getByText("All models are hidden.")).not.toBeInTheDocument();
  });
});
