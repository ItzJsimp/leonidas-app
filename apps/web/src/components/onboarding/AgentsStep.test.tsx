import { renderToStaticMarkup } from "react-dom/server";
import { EnvironmentId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";

vi.mock("@effect/atom-react", () => ({ useAtomValue: (value: unknown) => value }));
vi.mock("../../state/environments", () => ({
  useEnvironments: () => ({ environments: [{ environmentId: "test", label: "Computer" }] }),
  usePrimaryEnvironment: () => ({ environmentId: "test" }),
}));
vi.mock("../../state/server", () => ({
  serverEnvironment: { providersValueAtom: () => [], configValueAtom: () => null },
}));
vi.mock("../../state/session", () => ({ useEnvironmentScope: () => true }));
vi.mock("../../state/use-atom-command", () => ({ useAtomCommand: () => vi.fn() }));
vi.mock("../settings/CodexSetupSection", () => ({
  AddManagedCodexAccountDialog: () => null,
  CodexSetupSection: () => null,
}));
vi.mock("../chat/ProviderInstanceIcon", () => ({ ProviderInstanceIcon: () => null }));

import { AgentsStep } from "./AgentsStep";

it("shows ChatGPT as the default Codex account name", () => {
  const markup = renderToStaticMarkup(
    <AgentsStep
      environmentIds={[EnvironmentId.make("test")]}
      onBack={() => {}}
      onContinue={() => {}}
    />,
  );

  expect(markup).toContain(">ChatGPT<");
  expect(markup).not.toContain(">Codex<");
});
