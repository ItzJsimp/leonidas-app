import { useOwnerWindow } from "~/lib/ownerWindow";
import type { EnvironmentId } from "@t3tools/contracts";
import { useEffect, useRef } from "react";
import {
  composerTargetKey,
  useComposerDraftStore,
  type ComposerThreadTarget,
} from "../../composerDraftStore";
import { useEnvironmentQuery } from "../../state/query";
import { scribeLive, scribeSetCapture } from "../../state/scribe";
import { useAtomCommand } from "../../state/use-atom-command";
import { INITIAL_SCRIBE_LIVE } from "../scribe/scribeLive.logic";
import {
  basenameOfPath,
  extractComposerKeyterms,
  isComposerCaptureEligible,
  shouldCommitCapturedTranscript,
  spliceDraftText,
  type CommittedTranscriptMarker,
} from "./composerCapture.logic";

const LEASE_HEARTBEAT_MS = 8_000;
const KEYTERM_SYNC_DEBOUNCE_MS = 250;

interface CaptureOrigin {
  readonly target: ComposerThreadTarget;
  readonly anchorOffset: number;
}

/**
 * Module-scoped state so a take that started in Thread A still commits into Thread A's draft
 * if the user switches to Thread B before polish finishes, and so split panes never double-commit.
 */
const pendingOriginsByTargetKey = new Map<string, CaptureOrigin>();
const lastCommittedByEnv = new Map<string, CommittedTranscriptMarker>();

export interface UseComposerScribeCaptureOptions {
  readonly environmentId: EnvironmentId;
  readonly composerDraftTarget: ComposerThreadTarget;
  readonly paneActive: boolean;
  readonly canOperateThread: boolean;
  readonly composerRootRef: React.RefObject<HTMLElement | null>;
  readonly prompt: string;
  readonly cursor: number;
  readonly gitCwd: string | null;
  readonly gitBranch: string | null;
  readonly insertDictation: (text: string) => boolean;
}

export interface ComposerScribeCaptureState {
  readonly targetKey: string;
  readonly captureKeyterms: readonly string[];
  readonly dictationPreview: string;
  readonly dictationActive: boolean;
}

export function useComposerScribeCapture({
  environmentId,
  composerDraftTarget,
  paneActive,
  canOperateThread,
  composerRootRef,
  prompt,
  cursor,
  gitCwd,
  gitBranch,
  insertDictation,
}: UseComposerScribeCaptureOptions): ComposerScribeCaptureState {
  const targetKey = composerTargetKey(composerDraftTarget);
  const live =
    useEnvironmentQuery(scribeLive({ environmentId, input: {} })).data ?? INITIAL_SCRIBE_LIVE;
  const viaEngine = Boolean(window.desktopBridge) && live.connected === true;
  const runSetCapture = useAtomCommand(scribeSetCapture, { reportFailure: false });

  const projectName = basenameOfPath(gitCwd);
  const captureKeyterms = extractComposerKeyterms({ projectName, gitBranch, prompt });
  const keytermsSignature = captureKeyterms.join("\0");

  const latestRef = useRef({
    insertDictation,
    cursor,
    composerDraftTarget,
    targetKey,
    captureKeyterms,
    runSetCapture,
  });
  useEffect(() => {
    latestRef.current = {
      insertDictation,
      cursor,
      composerDraftTarget,
      targetKey,
      captureKeyterms,
      runSetCapture,
    };
  });

  // Record the origin thread + caret offset when this composer's take starts listening.
  useEffect(() => {
    if (!viaEngine) return;
    if (live.state === "listening" && live.captureTarget === targetKey) {
      pendingOriginsByTargetKey.set(targetKey, {
        target: latestRef.current.composerDraftTarget,
        anchorOffset: latestRef.current.cursor,
      });
    }
  }, [viaEngine, live.state, live.captureTarget, targetKey]);

  // Commit finished transcripts bound via Composer capture (same thread OR switched thread).
  const { transcriptSeq, lastTranscriptAt, lastCaptureTarget, lastTranscript } = live;
  useEffect(() => {
    if (!viaEngine) return;
    const envKey = String(environmentId);
    if (
      !shouldCommitCapturedTranscript(lastCommittedByEnv.get(envKey), {
        seq: transcriptSeq,
        at: lastTranscriptAt,
        captureTarget: lastCaptureTarget,
        transcript: lastTranscript,
      })
    ) {
      return;
    }
    const marker: CommittedTranscriptMarker = { seq: transcriptSeq, at: lastTranscriptAt };

    if (lastCaptureTarget === targetKey) {
      lastCommittedByEnv.set(envKey, marker);
      pendingOriginsByTargetKey.delete(lastCaptureTarget);
      const inserted = latestRef.current.insertDictation(`${lastTranscript} `);
      if (!inserted) {
        const store = useComposerDraftStore.getState();
        const originTarget = latestRef.current.composerDraftTarget;
        const existing = store.getComposerDraft(originTarget)?.prompt ?? "";
        store.setPrompt(
          originTarget,
          spliceDraftText(existing, latestRef.current.cursor, lastTranscript),
        );
      }
      return;
    }

    // User switched to another thread mid-take: commit cleanly into the originating draft.
    if (!lastCaptureTarget) return;
    const origin = pendingOriginsByTargetKey.get(lastCaptureTarget);
    if (!origin) return;
    lastCommittedByEnv.set(envKey, marker);
    pendingOriginsByTargetKey.delete(lastCaptureTarget);
    const store = useComposerDraftStore.getState();
    const existing = store.getComposerDraft(origin.target)?.prompt ?? "";
    store.setPrompt(origin.target, spliceDraftText(existing, origin.anchorOffset, lastTranscript));
  }, [
    viaEngine,
    environmentId,
    targetKey,
    transcriptSeq,
    lastTranscriptAt,
    lastCaptureTarget,
    lastTranscript,
  ]);

  // Publish & refresh the short-lived Composer capture lease while this pane owns focus.
  const lastLeaseEligibleRef = useRef(false);
  const view = useOwnerWindow();
  useEffect(() => {
    if (!viaEngine || !paneActive || !canOperateThread) {
      if (lastLeaseEligibleRef.current && viaEngine) {
        lastLeaseEligibleRef.current = false;
        void latestRef.current.runSetCapture({ environmentId, input: { eligible: false } });
      }
      return;
    }

    const computeEligible = () => {
      const windowFocused =
        typeof document !== "undefined" &&
        view.document.visibilityState === "visible" &&
        view.document.hasFocus();
      const activeEl =
        typeof document !== "undefined"
          ? (view.document.activeElement as HTMLElement | null)
          : null;
      return isComposerCaptureEligible(activeEl, composerRootRef.current, windowFocused);
    };

    const publish = (force = false) => {
      const eligible = computeEligible();
      if (!force && !eligible && !lastLeaseEligibleRef.current) return;
      lastLeaseEligibleRef.current = eligible;
      void latestRef.current.runSetCapture({
        environmentId,
        input: eligible
          ? {
              eligible: true,
              targetKey,
              keyterms: [...latestRef.current.captureKeyterms],
            }
          : { eligible: false },
      });
    };

    const clearNow = () => {
      if (!lastLeaseEligibleRef.current) return;
      lastLeaseEligibleRef.current = false;
      void latestRef.current.runSetCapture({ environmentId, input: { eligible: false } });
    };

    publish(true);

    let focusOutTimer: number | null = null;
    const cancelFocusOutTimer = () => {
      if (focusOutTimer !== null) {
        window.clearTimeout(focusOutTimer);
        focusOutTimer = null;
      }
    };
    const onFocusChange = () => {
      cancelFocusOutTimer();
      publish(false);
    };
    const onFocusOut = () => {
      cancelFocusOutTimer();
      // Defer one macrotask so intra-window focus hops (focusout -> focusin) never flicker false.
      focusOutTimer = window.setTimeout(() => {
        focusOutTimer = null;
        publish(false);
      }, 0);
    };
    const onBlur = () => {
      cancelFocusOutTimer();
      clearNow();
    };
    const onVisibilityChange = () => {
      cancelFocusOutTimer();
      if (view.document.visibilityState !== "visible") clearNow();
      else publish(false);
    };

    view.addEventListener("focus", onFocusChange);
    view.addEventListener("blur", onBlur);
    view.document.addEventListener("focusin", onFocusChange, true);
    view.document.addEventListener("focusout", onFocusOut, true);
    view.document.addEventListener("visibilitychange", onVisibilityChange);

    const heartbeat = window.setInterval(() => {
      if (computeEligible()) publish(true);
      else clearNow();
    }, LEASE_HEARTBEAT_MS);

    return () => {
      cancelFocusOutTimer();
      window.clearInterval(heartbeat);
      view.removeEventListener("focus", onFocusChange);
      view.removeEventListener("blur", onBlur);
      view.document.removeEventListener("focusin", onFocusChange, true);
      view.document.removeEventListener("focusout", onFocusOut, true);
      view.document.removeEventListener("visibilitychange", onVisibilityChange);
      clearNow();
    };
  }, [viaEngine, environmentId, paneActive, canOperateThread, targetKey, composerRootRef, view]);

  // Debounced refresh when @-mentions / project / branch keyterms change while eligible.
  useEffect(() => {
    if (!viaEngine || !paneActive || !canOperateThread || !lastLeaseEligibleRef.current) return;
    const keyterms = keytermsSignature ? keytermsSignature.split("\0") : [];
    const timer = window.setTimeout(() => {
      if (!lastLeaseEligibleRef.current) return;
      void latestRef.current.runSetCapture({
        environmentId,
        input: {
          eligible: true,
          targetKey,
          keyterms,
        },
      });
    }, KEYTERM_SYNC_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [viaEngine, environmentId, paneActive, canOperateThread, targetKey, keytermsSignature]);

  const isThisTargetCaptured = viaEngine && live.captureTarget === targetKey;
  const dictationActive =
    isThisTargetCaptured && (live.state === "listening" || live.state === "processing");
  const dictationPreview = dictationActive ? live.partial : "";

  return {
    targetKey,
    captureKeyterms,
    dictationPreview,
    dictationActive,
  };
}
