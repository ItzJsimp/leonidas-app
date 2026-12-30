import { useAtomValue } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  newComputerSettingsPatch,
  supportsSharedSettingsSync,
} from "@t3tools/client-runtime/state/shared-settings";
import type { EnvironmentId } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { useEffect } from "react";

import { toastManager } from "~/components/ui/toast";
import { userErrorToastFields } from "~/lib/userErrorToast";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useEnvironments, usePrimaryEnvironmentId } from "~/state/environments";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";

const pendingAtom = Atom.make<ReadonlyArray<EnvironmentId>>([]).pipe(
  Atom.keepAlive,
  Atom.withLabel("web:new-computers-awaiting-settings"),
);

/** Call after the user adds a computer. Adding a second route to a saved one does not count. */
export function queueNewComputerSettings(environmentId: EnvironmentId): void {
  appAtomRegistry.update(pendingAtom, (ids) =>
    ids.includes(environmentId) ? ids : [...ids, environmentId],
  );
}

/** Subscribes to the computers only while a new one waits for its settings. */
export function NewComputerSettingsCoordinator() {
  const pending = useAtomValue(pendingAtom);
  return pending.length > 0 ? <CopyToNewComputers pending={pending} /> : null;
}

function CopyToNewComputers({ pending }: { readonly pending: ReadonlyArray<EnvironmentId> }) {
  const { environments } = useEnvironments();
  const primaryId = usePrimaryEnvironmentId();
  const persist = useAtomCommand(serverEnvironment.updateSettings, { reportFailure: false });

  useEffect(() => {
    // The hosted app has no primary computer: copy from one that was already there.
    const source = environments.find((candidate) =>
      primaryId
        ? candidate.environmentId === primaryId
        : !pending.includes(candidate.environmentId) && candidate.serverConfig !== null,
    )?.serverConfig?.settings;
    if (!source) return;

    for (const environmentId of appAtomRegistry.get(pendingAtom)) {
      const target = environments.find((candidate) => candidate.environmentId === environmentId);
      if (!target?.serverConfig || !supportsSharedSettingsSync(target)) continue;
      // Leave the queue before the write: the copy happens once.
      appAtomRegistry.update(pendingAtom, (ids) => ids.filter((id) => id !== environmentId));
      if (environmentId === primaryId) continue;

      const patch = newComputerSettingsPatch(
        source,
        target.serverConfig.settings,
        target.serverConfig.environment.capabilities,
      );
      if (Object.keys(patch).length === 0) continue;
      void persist({ environmentId, input: { patch } }).then((result) => {
        if (result._tag === "Success") {
          toastManager.add({
            type: "success",
            title: `Your settings are on ${target.label}`,
            ...(source.defaultModelSelection && !patch.defaultModelSelection
              ? { description: "Choose its default model in Settings." }
              : {}),
          });
          return;
        }
        if (isAtomCommandInterrupted(result)) return;
        toastManager.add({
          type: "error",
          title: `Settings not copied to ${target.label}`,
          ...userErrorToastFields(squashAtomCommandFailure(result)),
        });
      });
    }
  }, [environments, pending, persist, primaryId]);

  return null;
}
