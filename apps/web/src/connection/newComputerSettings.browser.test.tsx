import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { DEFAULT_SERVER_SETTINGS, EnvironmentId } from "@t3tools/contracts";
import { AsyncResult, Atom } from "effect/reactivity";
import { describe, expect, it, vi } from "vite-plus/test";

import { act, render } from "../../test/render";

const environmentsAtom = Atom.make<ReadonlyArray<unknown>>([]).pipe(Atom.keepAlive);
const state = vi.hoisted(() => ({
  persist: vi.fn(),
  toast: vi.fn(),
}));

vi.mock(import("~/state/environments"), async (original) => ({
  ...(await original()),
  useEnvironments: (() => ({ environments: useAtomValue(environmentsAtom) })) as never,
  usePrimaryEnvironmentId: (() => "primary") as never,
}));
vi.mock(import("~/state/use-atom-command"), async (original) => ({
  ...(await original()),
  useAtomCommand: (() => state.persist) as never,
}));
vi.mock(import("~/components/ui/toast"), async (original) => {
  const actual = await original();
  return { ...actual, toastManager: { ...actual.toastManager, add: state.toast } };
});

import { appAtomRegistry } from "~/rpc/atomRegistry";
import { NewComputerSettingsCoordinator, queueNewComputerSettings } from "./newComputerSettings";

const computer = (id: string, phase: string, replyStyle: string) => ({
  environmentId: EnvironmentId.make(id),
  label: id,
  connection: { phase },
  serverConfig: {
    environment: { capabilities: { threadAutoSettlement: true } },
    settings: { ...DEFAULT_SERVER_SETTINGS, replyStyle },
  },
});

describe("NewComputerSettingsCoordinator", () => {
  it("copies to an added computer once, after it connects", async () => {
    state.persist.mockResolvedValue(AsyncResult.success(undefined));
    const primary = computer("primary", "connected", "short");
    const laptopId = EnvironmentId.make("laptop");
    const show = (phase: string) =>
      act(async () =>
        appAtomRegistry.set(environmentsAtom, [primary, computer("laptop", phase, "leonidas")]),
      );
    await render(
      <RegistryContext.Provider value={appAtomRegistry}>
        <NewComputerSettingsCoordinator />
      </RegistryContext.Provider>,
    );
    await show("connecting");
    await act(async () => queueNewComputerSettings(laptopId));
    expect(state.persist).not.toHaveBeenCalled();

    await show("connected");
    expect(state.persist).toHaveBeenCalledExactlyOnceWith({
      environmentId: laptopId,
      input: { patch: { replyStyle: "short" } },
    });
    expect(state.toast).toHaveBeenCalledExactlyOnceWith({
      type: "success",
      title: "Your settings are on laptop",
    });

    await show("connected");
    expect(state.persist).toHaveBeenCalledTimes(1);
  });
});
