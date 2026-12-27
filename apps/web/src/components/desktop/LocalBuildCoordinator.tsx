import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
  type DesktopLocalBuild,
  type EnvironmentId,
  MessageId,
  type ServerRestartPauseStatus,
  ThreadId,
} from "@t3tools/contracts";
import { useContext, useEffect, useRef } from "react";
import { create } from "zustand";

import { useStableCallback } from "~/hooks/useStableCallback";

import { useDesktopUpdateState, useUpdatePreferencesStore } from "../../state/desktopUpdate";
import { primaryEnvironmentIdAtom } from "../../state/primaryEnvironment";
import { serverEnvironment } from "../../state/server";
import {
  environmentThreadShells,
  runningThreadCountAtom,
  threadEnvironment,
} from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { installDesktopUpdate } from "../desktopUpdate.actions";
import { stackedThreadToast, toastManager } from "../ui/toast";
import {
  bringsApprovedChange,
  localChangeRepair,
  readyLocalBuild,
  resolveLocalApply,
  SAFE_POINT_LIMIT_MS,
} from "./localBuild.logic";
import {
  HOLD_CHECK_MS,
  noteRestartCommands,
  restartHoldStep,
  useRestartHoldStore,
} from "./restartHold";

const TICK_MS = 1_000;
const PAUSE_POLL_MS = 2_000;
/** A restart that has not closed this window by now failed, so the agents continue. */
const RESTART_GRACE_MS = 30_000;
const REPAIRS_KEY = "leonidas-local-build-repairs";

/** The restart that waits for running agents. The update button reads it, this component drives it. */
export const useLocalRestartStore = create<{
  readonly phase: "idle" | "pausing" | "asking" | "restarting";
  readonly waiting: ServerRestartPauseStatus["waiting"];
  /** The owner pressed Restart now, so background commands do not delay it. */
  readonly byHand: boolean;
  readonly set: (
    patch: Partial<{
      phase: "idle" | "pausing" | "asking" | "restarting";
      waiting: ServerRestartPauseStatus["waiting"];
      byHand: boolean;
    }>,
  ) => void;
}>()((set) => ({ phase: "idle", waiting: [], byHand: false, set: (patch) => set(patch) }));

/** The owner asked to apply the ready build now. Running agents reach a safe point first. */
export function applyLocalBuild(applies: DesktopLocalBuild["applies"], runningCount: number): void {
  if (applies !== "reload" && runningCount > 0) {
    useLocalRestartStore.getState().set({ phase: "pausing", waiting: [], byHand: true });
    return;
  }
  void installDesktopUpdate();
}

const readRepairs = (): string[] => {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(REPAIRS_KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter((key) => typeof key === "string") : [];
  } catch {
    return [];
  }
};

/** Applies local builds (opt-in dev feature). Renders nothing, and does nothing without a local build. */
export function LocalBuildCoordinator() {
  const active = useDesktopUpdateState()?.localBuild !== undefined;
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  return active && environmentId !== null ? (
    <ActiveCoordinator environmentId={environmentId} />
  ) : null;
}

function ActiveCoordinator({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const state = useDesktopUpdateState();
  const registry = useContext(RegistryContext);
  const runningCount = useAtomValue(runningThreadCountAtom);
  const enabled = useUpdatePreferencesStore((store) => store.autoUpdateWhenSafe);
  const phase = useLocalRestartStore((store) => store.phase);
  const setRestart = useLocalRestartStore((store) => store.set);
  const restartPause = useAtomCommand(serverEnvironment.restartPause, { reportFailure: false });
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const lastInputAtRef = useRef(0);
  const triedRef = useRef<string | null>(null);
  const nextHoldCheckRef = useRef(0);

  const callPause = useStableCallback(
    async (action: "start" | "status" | "cancel"): Promise<ServerRestartPauseStatus | null> => {
      const result = await restartPause({ environmentId, input: { action } });
      return result._tag === "Success" ? result.value : null;
    },
  );

  const restart = useStableCallback(async () => {
    // A team release that arrived during the pause would install instead. It waits until no agent runs.
    if (readyLocalBuild(state) === null) {
      void callPause("cancel");
      setRestart({ phase: "idle", waiting: [] });
      return;
    }
    setRestart({ phase: "restarting" });
    await installDesktopUpdate();
    window.setTimeout(() => {
      void callPause("cancel");
      setRestart({ phase: "idle", waiting: [], byHand: false });
    }, RESTART_GRACE_MS);
  });

  useEffect(() => {
    lastInputAtRef.current = Date.now();
    const markActive = () => {
      lastInputAtRef.current = Date.now();
    };
    const events = ["pointerdown", "keydown", "wheel"] as const;
    for (const name of events) window.addEventListener(name, markActive, { passive: true });
    return () => {
      for (const name of events) window.removeEventListener(name, markActive);
    };
  }, []);

  // A reload loses this window's part of a pause, but the agents still wait. Pick it up again.
  useEffect(() => {
    void callPause("status").then((status) => {
      if (status?.active) setRestart({ phase: "pausing", waiting: status.waiting });
    });
  }, [callPause, setRestart]);

  const nextStep = useStableCallback(() => {
    const sha = state?.localUpdateSha;
    if (sha === undefined || triedRef.current === sha) return null;
    if (useLocalRestartStore.getState().phase !== "idle") return null;
    const build = readyLocalBuild(state);
    const step = resolveLocalApply({
      build,
      enabled,
      runningCount,
      idleMs: Date.now() - lastInputAtRef.current,
    });
    return build === null || step === null ? null : { sha, build, step };
  });
  const tick = useStableCallback(async () => {
    let next = nextStep();
    if (next === null) return;
    if (next.step !== "reload") {
      if (Date.now() < nextHoldCheckRef.current) return;
      nextHoldCheckRef.current = Date.now() + HOLD_CHECK_MS;
      const status = await callPause("status");
      const hold = noteRestartCommands(status?.commands ?? [], Date.now());
      const holdStep = restartHoldStep({ ...hold, approved: bringsApprovedChange(next.build) });
      // The server took a moment: the owner may type again, or a newer build may be ready.
      next = nextStep();
      if (holdStep === "wait" || next === null) return;
      if (holdStep === "pause") next = { ...next, step: "pause-agents" };
    }
    // One automatic try for each build. The button in the rail tries again.
    triedRef.current = next.sha;
    if (next.step === "pause-agents") {
      setRestart({ phase: "pausing", waiting: [], byHand: false });
    } else if (next.step === "restart") void restart();
    else void installDesktopUpdate();
  });
  useEffect(() => {
    const timer = window.setInterval(() => void tick(), TICK_MS);
    return () => window.clearInterval(timer);
  }, [tick]);

  useEffect(() => {
    if (phase !== "pausing" && phase !== "asking") return;
    let stopped = false;
    let timer = 0;
    const deadline = Date.now() + SAFE_POINT_LIMIT_MS;
    const poll = async () => {
      const status = await callPause("start");
      if (stopped) return;
      const hold = noteRestartCommands(status?.commands ?? [], Date.now());
      const commandsDone =
        useLocalRestartStore.getState().byHand ||
        restartHoldStep({ ...hold, approved: true }) === "go";
      if (status?.active && status.waiting.length === 0 && commandsDone) {
        void restart();
        return;
      }
      setRestart({
        ...(status === null ? {} : { waiting: status.waiting }),
        // No answer means the server cannot pause agents, so the owner decides now.
        ...(phase === "pausing" && (status === null || Date.now() >= deadline)
          ? { phase: "asking" as const }
          : {}),
      });
      timer = window.setTimeout(() => void poll(), PAUSE_POLL_MS);
    };
    void poll();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [callPause, phase, restart, setRestart]);

  // Five minutes passed: name the slow agents and let the owner decide.
  useEffect(() => {
    if (phase !== "asking") return;
    const names = [
      ...useLocalRestartStore.getState().waiting.map((thread) => thread.title),
      ...useRestartHoldStore.getState().commands.map((command) => command.label),
    ];
    const toastId = toastManager.add(
      stackedThreadToast({
        type: "warning",
        title: "Restart for the local build?",
        description:
          names.length === 0
            ? "Some agents may lose the step they are on."
            : `Still working: ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}. They continue after the restart, but lose the command they run now.`,
        timeout: 0,
        actionProps: { children: "Restart now", onClick: () => void restart() },
        data: {
          secondaryActionProps: {
            children: "Wait 5 minutes",
            onClick: () => setRestart({ phase: "pausing" }),
          },
        },
      }),
    );
    return () => toastManager.close(toastId);
  }, [phase, restart, setRestart]);

  // A change that conflicts or did not land goes back to the chat that made it, once.
  const changes = state?.localBuild?.changes;
  useEffect(() => {
    for (const change of changes ?? []) {
      const repair = localChangeRepair(change);
      if (repair === null) continue;
      const sent = readRepairs();
      if (sent.includes(repair.key)) continue;
      const threadId = ThreadId.make(change.threadId);
      const thread = registry
        .get(environmentThreadShells.environmentThreadsAtom(environmentId))
        .find((candidate) => candidate.id === threadId);
      if (thread === undefined) continue;
      window.localStorage.setItem(REPAIRS_KEY, JSON.stringify([...sent.slice(-50), repair.key]));
      void startTurn({
        environmentId,
        input: {
          threadId,
          message: {
            messageId: MessageId.make(`local-build:${repair.key}`),
            role: "user",
            text: repair.text,
            attachments: [],
          },
          runtimeMode: thread.runtimeMode,
          interactionMode: thread.interactionMode,
          dispatchMode: "queue",
        },
      });
    }
  }, [changes, environmentId, registry, startTurn]);

  return null;
}
