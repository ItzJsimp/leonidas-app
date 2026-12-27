import { ProviderDriverKind, ProviderInstanceId, type ServerProvider } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { ProviderModelPicker } from "./ProviderModelPicker";

vi.mock(import("~/hooks/useSettings"), async (original) => ({
  ...(await original()),
  useEnvironmentModelPreferences: () => ({
    favorites: [{ provider: ProviderInstanceId.make("claudeAgent"), model: "favorite-model" }],
    providerModelPreferences: {},
  }),
}));

function provider(instanceId: string, displayName: string): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make(instanceId),
    driver: ProviderDriverKind.make("claudeAgent"),
    displayName,
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-12-26T00:00:00.000Z",
    models: [],
    slashCommands: [],
    skills: [],
  };
}

const entries = deriveProviderInstanceEntries([
  provider("claudeAgent", "First account"),
  provider("claudeAgent_second", "Second account"),
]);

describe("ProviderModelPicker reopening", () => {
  it("opens on the account of the chosen model, not on favorites", async () => {
    await using _screen = await render(
      <ProviderModelPicker
        environmentId={null}
        activeInstanceId={entries[1]!.instanceId}
        model="chosen-model"
        lockedProvider={null}
        instanceEntries={entries}
        modelOptionsByInstance={
          new Map([
            [entries[0]!.instanceId, [{ slug: "favorite-model", name: "Favorite model" }]],
            [entries[1]!.instanceId, [{ slug: "chosen-model", name: "Chosen model" }]],
          ])
        }
        onInstanceModelChange={() => {}}
      />,
    );
    const trigger = document.querySelector("button")!;

    for (const _open of [1, 2]) {
      await userEvent.click(trigger);
      await expect.element(page.getByRole("option", { name: /Chosen model/ })).toBeVisible();
      await expect.element(page.getByText("Favorite model")).not.toBeInTheDocument();
      // Look at another tab, then close: the next open must come back to the chosen model.
      await userEvent.click(page.getByRole("button", { name: "Favorites", exact: true }));
      await userEvent.keyboard("{Escape}");
      await expect.element(page.getByPlaceholder("Search models...")).not.toBeInTheDocument();
    }
  });
});
