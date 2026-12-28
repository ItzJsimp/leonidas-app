import { useAtomValue } from "@effect/atom-react";
import {
  executeAtomQuery,
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { VoiceError, type EnvironmentId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { MicIcon } from "lucide-react";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { useEnvironmentQuery } from "../../state/query";
import { scribeLive, scribeStart, scribeStop } from "../../state/scribe";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { useSplitPane } from "../split/splitPaneContext";
import { commandErrorMessage, dictateButton } from "../scribe/home.logic";
import { INITIAL_SCRIBE_LIVE } from "../scribe/scribeLive.logic";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogPopup,
  DialogTitle,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogFooter,
} from "../ui/dialog";
import { DiscordTip, shouldShowDiscordTip } from "./DiscordTip";
import { DiscordWalkthrough } from "./DiscordWalkthrough";
import { stepEngineTake, type EngineTake } from "./engineDictation";
import { VoiceSetup } from "./VoiceSetup";
import { recordVoice, voiceAudioBase64 } from "./recordVoice";
import { ScribePill } from "./ScribePill";
import { describeVoiceFailure } from "./voiceErrors";
import { claimUnfinishedTake, keepTake, type KeptTake } from "./takeVault";
import { voiceTake, type VoiceTake } from "./voiceTake";
import { Tip } from "~/components/twoState/Tip";

const isVoiceError = Schema.is(VoiceError);

export const ComposerVoiceButton = memo(function ComposerVoiceButton({
  environmentId,
  disabled,
  onText,
  globalTrigger = false,
  onHoldChange,
  captureTargetKey,
  getCaptureKeyterms,
}: {
  environmentId: EnvironmentId;
  disabled: boolean;
  onText: (text: string) => boolean;
  /** Answer the OS-wide dictation trigger (desktop) when this composer's pane is active. */
  globalTrigger?: boolean;
  /** True while a take, its audio or a message needs this button to stay mounted. */
  onHoldChange?: (held: boolean) => void;
  /** Originating chat composer target key for Composer capture streaming. */
  captureTargetKey?: string | undefined;
  /** Reads the context keyterms (project, git branch, @-files) for live STT when a take starts. */
  getCaptureKeyterms?: (() => readonly string[]) | undefined;
}) {
  const [state, setState] = useState<"idle" | "starting" | "listening" | "writing" | "done">(
    "idle",
  );
  const [setup, setSetup] = useState(false);
  const [discordTip, setDiscordTip] = useState(false);
  const [discordSteps, setDiscordSteps] = useState(false);
  const [error, setError] = useState("");
  const [retainedText, setRetainedText] = useState("");
  const [seconds, setSeconds] = useState(0);
  /** A take that did not transcribe, kept for Retry until dismissed or replaced. */
  const [failedTake, setFailedTake] = useState<Pick<VoiceTake, "text"> | null>(null);
  /** The saved audio of the take on screen, until its words are in the composer. */
  const kept = useRef<KeptTake | null>(null);
  const offering = useRef<AbortController | null>(null);
  const held = state !== "idle" || setup || discordSteps || Boolean(error || retainedText);
  useEffect(() => {
    onHoldChange?.(held);
    return () => onHoldChange?.(false);
  }, [held, onHoldChange]);
  const recording = useRef<ReturnType<typeof recordVoice> | null>(null);
  const active = useRef(true);
  const busy = useRef(false);
  // A global stop can arrive while the mic is still opening; apply it once the recording exists.
  const opening = useRef(false);
  const pendingEnd = useRef<"stop" | "cancel" | null>(null);
  const { active: paneActive } = useSplitPane();
  const insert = useRef(onText);
  useEffect(() => {
    insert.current = onText;
  }, [onText]);
  // One dictation system: on the desktop app the Scribe engine records, polishes and rewrites, the
  // same as Mouse 5. The in-app recorder below stays for browsers, where the engine's mic is not theirs.
  const live =
    useEnvironmentQuery(scribeLive({ environmentId, input: {} })).data ?? INITIAL_SCRIBE_LIVE;
  const viaEngine = Boolean(window.desktopBridge) && live.connected === true;
  const engineButton = dictateButton(live.connected, live.state);
  const engineTake = useRef<EngineTake>("idle");
  const runStart = useAtomCommand(scribeStart, { reportFailure: false });
  const runStop = useAtomCommand(scribeStop, { reportFailure: false });
  const canEngine = useAtomValue(scribeStart.permissionAtom(environmentId));
  useEffect(() => {
    if (!viaEngine) return;
    const step = stepEngineTake(engineTake.current, live.state, live.lastTranscript);
    engineTake.current = step.take;
    // Captured takes are committed persistently by `useComposerScribeCapture` (surviving
    // thread switches). Keep this path only for engines before v1.11 or non-captured mics.
    // A pasted take already landed where the user is, so inserting here would double it.
    if (step.insert !== null && !live.lastCaptureTarget && !live.lastPasted) {
      if (!insert.current(`${step.insert} `)) setRetainedText(step.insert);
    }
  }, [viaEngine, live.state, live.lastTranscript, live.lastCaptureTarget, live.lastPasted]);
  const pressEngine = async () => {
    if (engineButton.action === "none") return;
    setError("");
    const result =
      engineButton.action === "start"
        ? await runStart({
            environmentId,
            input: captureTargetKey
              ? {
                  mode: "toggle",
                  capture: true,
                  targetKey: captureTargetKey,
                  keyterms: getCaptureKeyterms ? [...getCaptureKeyterms()] : undefined,
                }
              : { mode: "toggle" },
          })
        : await runStop({
            environmentId,
            input: { paste: engineTake.current === "idle" && !live.captureTarget },
          });
    if (engineButton.action === "start" && result._tag === "Success")
      engineTake.current = "started";
    if (result._tag !== "Success" && !isAtomCommandInterrupted(result)) {
      setError(commandErrorMessage(squashAtomCommandFailure(result)));
    }
  };
  // Read ahead of the first tap, so a user with no key gets setup and not a microphone prompt.
  const knownStatus = useEnvironmentQuery(
    window.desktopBridge ? null : serverEnvironment.voiceStatus({ environmentId, input: {} }),
  ).data;
  const transcribe = useAtomCommand(serverEnvironment.transcribeVoice, { reportFailure: false });
  const clear = useAtomCommand(serverEnvironment.clearVoiceKey, { reportFailure: false });
  const allowed = useAtomValue(serverEnvironment.transcribeVoice.permissionAtom(environmentId));
  const canClear = useAtomValue(serverEnvironment.clearVoiceKey.permissionAtom(environmentId));
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      // Not `cancel`: the user left in the middle of a take, and the next composer offers it.
      recording.current?.stop();
      if (!recording.current) kept.current?.release();
    };
  }, []);
  useEffect(() => {
    if (state !== "listening") return;
    const timer = setInterval(() => setSeconds((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [state]);
  const transcribePart = async (part: Blob): Promise<string> => {
    const audioBase64 = await voiceAudioBase64(part);
    const result = await transcribe({
      environmentId,
      input: { audioBase64, mimeType: part.type, polish: true },
    });
    if (result._tag === "Success") return result.value.text;
    const failure = squashAtomCommandFailure(result);
    // Silence in one part of a long take is not a failure of the take.
    if (isVoiceError(failure) && failure.reason === "empty_audio") return "";
    throw failure;
  };
  const transcribePartRef = useRef(transcribePart);
  useEffect(() => {
    transcribePartRef.current = transcribePart;
  });
  /** The words are safe, or the user does not want them. */
  const forgetTake = () => {
    void kept.current?.discard();
    kept.current = null;
    offerUnfinished();
  };
  /** Shows a take that a closed page, a lost connection or a chat switch left behind. */
  const offerUnfinished = () => {
    offering.current?.abort();
    const abort = new AbortController();
    offering.current = abort;
    void claimUnfinishedTake(abort.signal)
      .then((found) => {
        if (!found) return;
        if (abort.signal.aborted || busy.current || kept.current) return found.release();
        kept.current = found;
        let take: VoiceTake | null = null;
        setFailedTake({
          // Nothing is sent before the user asks for it.
          text: () => {
            if (!take) {
              take = voiceTake((part) => transcribePartRef.current(part));
              found.parts.forEach(take.add);
            }
            return take.text();
          },
        });
        setError("Your last dictation did not finish. The audio is saved.");
      })
      .catch(() => {});
  };
  const offerRef = useRef(offerUnfinished);
  useEffect(() => {
    offerRef.current = offerUnfinished;
  });
  useEffect(() => {
    offerRef.current();
    return () => offering.current?.abort();
  }, []);
  /** Resolves true when the words reached the composer. A failure keeps the audio. */
  const write = async (take: Pick<VoiceTake, "text">) => {
    setState("writing");
    let text: string;
    try {
      text = await take.text();
    } catch (failure) {
      if (active.current) setFailedTake(take);
      throw failure;
    }
    if (!active.current) return false;
    setFailedTake(null);
    if (!text) {
      forgetTake();
      throw new VoiceError({ reason: "empty_audio" });
    }
    if (insert.current(`${text} `)) {
      forgetTake();
      return true;
    }
    setRetainedText(text);
    return false;
  };
  /** The pill says Pasted for a moment; a new take in that time keeps its own state. */
  const settle = (pasted: boolean) => {
    setState(pasted ? "done" : "idle");
    if (pasted)
      setTimeout(() => active.current && setState((now) => (now === "done" ? "idle" : now)), 1100);
  };
  const retry = async () => {
    if (busy.current || !failedTake) return;
    busy.current = true;
    setError("");
    let pasted = false;
    try {
      pasted = await write(failedTake);
    } catch (failure) {
      if (active.current) setError(describeVoiceFailure(failure));
    } finally {
      busy.current = false;
      if (active.current) settle(pasted);
    }
  };
  const start = async (viaGlobal = false) => {
    if (busy.current) {
      if (viaGlobal) void window.desktopBridge?.dictationEnded?.();
      return;
    }
    // Tells the desktop hook a composer owns this dictation; without it the hook ends it itself.
    if (viaGlobal) void window.desktopBridge?.dictationStarted?.();
    busy.current = true;
    opening.current = true;
    let pasted = false;
    setError("");
    setState("starting");
    try {
      // The server call takes seconds on a phone, so the mic never waits for it. Only a user with
      // no key yet waits: setup comes first, not a microphone prompt.
      const readStatus = executeAtomQuery(
        appAtomRegistry,
        serverEnvironment.voiceStatus({ environmentId, input: {} }),
        { refresh: true, reportFailure: false },
      );
      const lacksKey = readStatus.then(
        (status) => status._tag === "Success" && !status.value.keyConfigured,
      );
      if (knownStatus?.keyConfigured === false && (await lacksKey)) {
        if (active.current) setSetup(true);
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        throw new Error("Microphone access needs the desktop app or an HTTPS connection.");
      }
      void shouldShowDiscordTip().then((show) => active.current && setDiscordTip(show));
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const take = voiceTake(transcribePart);
      // An older failed take stays saved. It comes back after this one.
      kept.current?.release();
      const audio = keepTake();
      kept.current = audio;
      const session = recordVoice(stream, take.add, audio.save);
      recording.current = session;
      opening.current = false;
      if (pendingEnd.current) session[pendingEnd.current]();
      setSeconds(0);
      setFailedTake(null);
      setState("listening");
      void lacksKey.then((lacks) => {
        if (!lacks || !active.current || recording.current !== session) return;
        session.cancel();
        setSetup(true);
      });
      const blob = await session.result;
      recording.current = null;
      if (!active.current) return audio.release();
      if (!blob) return forgetTake();
      take.add(blob);
      pasted = await write(take);
    } catch (failure) {
      if (active.current) setError(describeVoiceFailure(failure));
    } finally {
      busy.current = false;
      opening.current = false;
      pendingEnd.current = null;
      if (active.current) settle(pasted);
      else kept.current?.release();
      // Releases the Discord mute key at once when setup, the mic or the transcription failed.
      if (viaGlobal) void window.desktopBridge?.dictationEnded?.();
    }
  };
  // The engine shows its own pill, so the button only mirrors its state.
  const shown = viaEngine
    ? live.state === "listening"
      ? "listening"
      : live.state === "processing"
        ? "writing"
        : "idle"
    : state;
  const levelOfTake = useCallback(() => recording.current?.level() ?? 0, []);
  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  });
  useEffect(() => {
    if (!globalTrigger || !paneActive) return;
    return window.desktopBridge?.onMenuAction((action) => {
      if (action === "dictation-start") return void startRef.current(true);
      const end =
        action === "dictation-stop" ? "stop" : action === "dictation-cancel" ? "cancel" : null;
      if (!end) return;
      if (recording.current) recording.current[end]();
      else if (opening.current) pendingEnd.current = end;
    });
  }, [globalTrigger, paneActive]);
  return (
    <>
      <div className="relative flex items-center gap-1">
        <Tip
          text={
            shown === "listening"
              ? viaEngine
                ? "Stop dictation"
                : `Stop dictation (${seconds}s)`
              : "Dictate a prompt"
          }
        >
          <Button
            type="button"
            variant={shown === "listening" ? "recording" : "ghost"}
            size="icon"
            disabled={
              shown === "starting" ||
              shown === "writing" ||
              ((shown === "idle" || shown === "done") &&
                (disabled || !(viaEngine ? canEngine : allowed)))
            }
            aria-label={
              shown === "listening"
                ? "Stop dictation"
                : shown === "writing"
                  ? "Writing dictation"
                  : "Dictate a prompt"
            }
            onPointerDown={(event) => event.preventDefault()}
            onClick={() =>
              viaEngine
                ? void pressEngine()
                : shown === "listening"
                  ? recording.current?.stop()
                  : void start()
            }
          >
            <MicIcon aria-hidden className="size-4" />
          </Button>
        </Tip>
        {shown === "starting" && (
          <span role="status" className="text-xs text-muted-foreground">
            Opening mic...
          </span>
        )}
        {!viaEngine && (state === "listening" || state === "writing" || state === "done") && (
          <ScribePill
            phase={state}
            seconds={seconds}
            level={levelOfTake}
            onStop={() => recording.current?.stop()}
            onCancel={() => recording.current?.cancel()}
          />
        )}
        {discordTip && (
          <DiscordTip
            onOpen={() => {
              setDiscordTip(false);
              setDiscordSteps(true);
            }}
            onDismiss={() => setDiscordTip(false)}
          />
        )}
        {(error || retainedText) && (
          <div className="absolute right-0 bottom-full z-20 mb-2 w-72 max-sm:-right-24 rounded-lg border bg-popover p-3 text-sm shadow-lg">
            {error && <p role="alert">{error}</p>}
            {retainedText && (
              <>
                <p>Dictation is ready. Insert it when the message box is available.</p>
                <textarea
                  aria-label="Saved dictation"
                  readOnly
                  value={retainedText}
                  className="mt-2 w-full"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    if (!onText(`${retainedText} `)) return;
                    setRetainedText("");
                    forgetTake();
                  }}
                >
                  Insert text
                </Button>
              </>
            )}
            {error && failedTake && (
              <Button type="button" size="sm" onClick={() => void retry()}>
                Retry
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setError("");
                setRetainedText("");
                setFailedTake(null);
                forgetTake();
              }}
            >
              Dismiss
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setSetup(true)}>
              Voice setup
            </Button>
          </div>
        )}
      </div>
      <DiscordWalkthrough open={discordSteps} onOpenChange={setDiscordSteps} />
      <Dialog open={setup} onOpenChange={setSetup}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Set up voice</DialogTitle>
            <DialogDescription>Connect your Groq key to dictate in Leonidas.</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <VoiceSetup environmentId={environmentId} onReady={() => setSetup(false)} />
          </DialogPanel>
          {canClear && (
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                onClick={async () => {
                  const result = await clear({ environmentId, input: {} });
                  if (result._tag === "Success") setSetup(false);
                  else setError("The key could not be removed. Try again.");
                }}
              >
                Remove saved key
              </Button>
            </DialogFooter>
          )}
        </DialogPopup>
      </Dialog>
    </>
  );
});
