import type { EnvironmentId } from "@t3tools/contracts";
import { CircleIcon, PauseIcon, PlayIcon, SquareIcon, Undo2Icon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { toastManager } from "../ui/toast";
import { BufferCard } from "./BufferCard";
import { DiscordNamesDialog } from "./DiscordNamesCard";
import { AppTile, MeetingAudioPanel } from "./MeetingAudioPanel";
import {
  chosenApps,
  elapsedLabel,
  formatClock,
  liveTail,
  loadChoice,
  NO_SOURCES,
  parseDetect,
  parseDiscord,
  parseLive,
  parseSources,
  saveChoice,
  startBody,
  type AudioChoice,
  type AudioSources,
  type DiscordStatus,
  type MeetingLive,
} from "./meetings.logic";
import type { Call } from "./useMeetingsCall";

const LIVE_POLL_MS = 1500;
const IDLE_POLL_MS = 6000;
const TAIL_LINES = 6;
const IDLE: MeetingLive = parseLive(null);

/** Record, stop and watch a meeting as it happens. Detects a call app and offers to record it. */
export function MeetingsLive(props: {
  readonly environmentId: EnvironmentId;
  readonly call: Call;
  readonly onChanged: () => Promise<void>;
}) {
  const { call, onChanged } = props;
  const [live, setLive] = useState<MeetingLive>(IDLE);
  const [detected, setDetected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sources, setSources] = useState<AudioSources>(NO_SOURCES);
  const [choice, setChoice] = useState<AudioChoice>(loadChoice);
  const [discord, setDiscord] = useState<DiscordStatus | null>(null);
  const [discordOpen, setDiscordOpen] = useState(false);
  // The apps this meeting records, fixed when it starts (the detected call app is added then).
  const [recordedApps, setRecordedApps] = useState<readonly string[] | null>(null);
  const toasted = useRef<string | null>(null);
  const wasRecording = useRef(false);
  // The toast and the button read the newest choice without restarting the poll.
  const latest = useRef({ choice, sources });
  useEffect(() => {
    latest.current = { choice, sources };
  }, [choice, sources]);

  const refreshDiscord = async () => {
    const result = await call("GET", "discord");
    if (result.ok) setDiscord(parseDiscord(result.value));
  };
  useEffect(() => {
    let stale = false;
    void call("GET", "discord").then((result) => {
      if (!stale && result.ok) setDiscord(parseDiscord(result.value));
    });
    return () => {
      stale = true;
    };
  }, [call]);

  const update = (next: AudioChoice) => {
    setChoice(next);
    saveChoice(next);
  };

  const start = useCallback(
    async (app: string | null) => {
      setBusy(true);
      const now = latest.current;
      setRecordedApps(chosenApps(now.choice, app, now.sources));
      const result = await call("POST", "start", startBody(now.choice, app, now.sources));
      setBusy(false);
      if (!result.ok && result.message !== null) {
        toastManager.add({ type: "error", title: "Could not start", description: result.message });
      }
      await onChanged();
    },
    [call, onChanged],
  );

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      if (document.hidden) return;
      const result = await call("GET", "live");
      if (cancelled || !result.ok) return;
      const next = parseLive(result.value);
      setLive(next);
      // A meeting that just ended appears in the list now.
      if (wasRecording.current && !next.recording) void onChanged();
      wasRecording.current = next.recording;
      // Recording, or the buffer is armed: the call prompt would ask a second time.
      if (next.recording || next.phase === "armed") return setDetected(null);
      const found = await call("GET", "detect");
      const listed = await call("GET", "sources");
      if (!cancelled && listed.ok) setSources(parseSources(listed.value));
      if (cancelled || !found.ok) return;
      const app = parseDetect(found.value);
      setDetected(app);
      if (app !== null && toasted.current !== app) {
        toasted.current = app;
        toastManager.add({
          type: "info",
          title: `${app} call detected`,
          description: "Record this meeting?",
          actionProps: { children: "Record", onClick: () => void start(app) },
        });
      } else if (app === null) {
        toasted.current = null;
      }
    };
    void tick();
    const timer = setInterval(
      () => void tick(),
      live.recording || live.phase === "finishing" ? LIVE_POLL_MS : IDLE_POLL_MS,
    );
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [call, live.recording, live.phase, onChanged, start]);

  const bufferStep = async (path: "buffer/save" | "buffer/stop", failed: string) => {
    setBusy(true);
    const result = await call("POST", path);
    setBusy(false);
    if (!result.ok && result.message !== null) {
      toastManager.add({ type: "error", title: failed, description: result.message });
    }
    await onChanged();
  };

  const stop = async () => {
    setBusy(true);
    const result = await call("POST", "stop");
    setBusy(false);
    if (!result.ok && result.message !== null) {
      toastManager.add({ type: "error", title: "Could not stop", description: result.message });
    }
    await onChanged();
  };

  const pause = async (on: boolean) => {
    setBusy(true);
    const result = await call("POST", on ? "pause" : "resume");
    setBusy(false);
    if (!result.ok) {
      if (result.message !== null) {
        toastManager.add({
          type: "error",
          title: on ? "Could not pause" : "Could not resume",
          description: result.message,
        });
      }
      return;
    }
    // The engine acts within a quarter second. Show it now; the next poll confirms.
    setLive((current) => ({ ...current, paused: on }));
  };

  if (live.phase === "finishing") {
    return (
      <p className="border-b px-4 py-3 text-sm text-muted-foreground" aria-live="polite">
        Finishing the meeting: transcribing the last audio and writing notes…
      </p>
    );
  }

  const dialog = (
    <DiscordNamesDialog
      environmentId={props.environmentId}
      status={discord}
      refresh={refreshDiscord}
      open={discordOpen}
      onOpenChange={setDiscordOpen}
    />
  );

  if (!live.recording) {
    return (
      <div className="flex flex-col gap-2 border-b px-4 py-3">
        {live.phase === "armed" ? (
          <div className="flex flex-wrap items-center gap-3 text-sm" role="status">
            <span aria-hidden className="size-2.5 rounded-full bg-state" />
            <span className="font-medium">
              Replay buffer {live.windowMin} min, {live.fillPct}% full
            </span>
            <Button
              size="sm"
              disabled={busy}
              onClick={() => void bufferStep("buffer/save", "Could not start from the buffer")}
            >
              Start from {live.windowMin} min ago
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => void bufferStep("buffer/stop", "Could not turn the buffer off")}
            >
              Turn off
            </Button>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="destructive"
            disabled={busy}
            onClick={() => void start(detected)}
          >
            <CircleIcon aria-hidden className="fill-current" />
            Record meeting
          </Button>
          <MeetingAudioPanel
            sources={sources}
            choice={choice}
            detected={detected}
            discord={discord}
            onSetupDiscord={() => setDiscordOpen(true)}
            onChange={update}
          />
          <Popover>
            <PopoverTrigger
              render={
                <Button size="sm" variant="ghost" aria-label="Replay buffer">
                  <Undo2Icon aria-hidden />
                  Replay buffer
                </Button>
              }
            />
            <PopoverPopup align="start" width="lg">
              <BufferCard key={live.phase} environmentId={props.environmentId} />
            </PopoverPopup>
          </Popover>
        </div>
        {dialog}
      </div>
    );
  }

  const tail = liveTail(live, TAIL_LINES);
  // After a reload mid-meeting the app list is unknown, so the strip shows no app names.
  const recorded = recordedApps;
  const notRecorded =
    recorded === null
      ? []
      : sources.apps.map((app) => app.name).filter((name) => !recorded.includes(name));
  const mic =
    (sources.mics.find((device) => device.id === choice.mic) ?? sources.mics.find((d) => d.default))
      ?.name ?? "Default mic";
  return (
    <div className="flex flex-col gap-3 border-b px-4 py-3">
      <div className="overflow-hidden rounded-lg border">
        <div className="flex flex-wrap items-center gap-3 px-4 py-2.5">
          <span className="flex items-center gap-2 text-sm font-medium" role="status">
            <span
              aria-hidden
              className={cn("size-2.5 rounded-full", live.paused ? "bg-warning" : "bg-destructive")}
            />
            {live.paused ? "Meeting paused" : "Recording"}
            <span className="font-mono tabular-nums text-muted-foreground">
              {elapsedLabel(live.elapsedMs)}
            </span>
          </span>
          <span className="flex-1" />
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => void pause(!live.paused)}
          >
            {live.paused ? <PlayIcon aria-hidden /> : <PauseIcon aria-hidden />}
            {live.paused ? "Resume" : "Pause"}
          </Button>
          <Button size="sm" variant="destructive" disabled={busy} onClick={() => void stop()}>
            <SquareIcon aria-hidden className="fill-current" />
            Stop
          </Button>
        </div>
        <div
          className={cn(
            "grid divide-x border-t",
            recorded === null ? "sm:grid-cols-2" : "sm:grid-cols-3",
          )}
        >
          <Source heading="Your mic" level={live.levels.me}>
            <span className="truncate">{mic}</span>
          </Source>
          <Source heading="Call audio" level={live.levels.them}>
            {recorded === null ? null : recorded.length === 0 ? (
              <span>All computer audio</span>
            ) : (
              recorded.map((name) => (
                <span key={name} className="flex items-center gap-1.5">
                  <AppTile name={name} />
                  {name}
                </span>
              ))
            )}
          </Source>
          {recorded === null ? null : (
            <Source heading="Not recorded">
              {notRecorded.length === 0 ? (
                <span className="text-muted-foreground">Nothing else is playing</span>
              ) : (
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  {notRecorded.map((name) => (
                    <AppTile key={name} name={name} />
                  ))}
                  <span className="truncate">{notRecorded.join(", ")}</span>
                </span>
              )}
            </Source>
          )}
        </div>
      </div>
      {live.notices.map((notice) => (
        <p key={notice} role="alert" className="text-sm text-destructive-foreground">
          {notice}
        </p>
      ))}
      {live.failed > 0 ? (
        <p role="alert" className="text-sm text-destructive-foreground">
          {live.failed} part{live.failed === 1 ? "" : "s"} could not be transcribed. You can
          transcribe the meeting again when it ends.
        </p>
      ) : null}
      <div aria-label="Live transcript" className="flex flex-col gap-1.5 text-sm">
        {tail.length === 0 ? (
          <p className="text-muted-foreground">
            Text appears here about every 25 seconds{live.pending > 0 ? " (working…)" : ""}.
          </p>
        ) : (
          tail.map((segment, index) => (
            <p key={`${index}-${segment.t0}`} className="flex gap-3">
              <span className="w-12 shrink-0 font-mono text-xs leading-5 text-muted-foreground tabular-nums">
                {formatClock(segment.t0)}
              </span>
              <span className="w-20 shrink-0 truncate font-medium">{segment.speaker}</span>
              <span className="min-w-0 flex-1">{segment.text}</span>
            </p>
          ))
        )}
      </div>
      <MeetingAsk call={call} path="live/ask" label="Ask about this meeting so far" />
    </div>
  );
}

/** One cell of the recording strip: what it is, its names, and a level bar when it has one. */
function Source(props: {
  readonly heading: string;
  readonly level?: number;
  readonly children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 px-4 py-3">
      <h3 className="text-2xs font-medium tracking-wide text-muted-foreground uppercase">
        {props.heading}
      </h3>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium">
        {props.children}
      </div>
      {props.level === undefined ? null : <LevelBar label={props.heading} value={props.level} />}
    </div>
  );
}

const SEGMENTS = 14;

function LevelBar(props: { readonly label: string; readonly value: number }) {
  const lit = Math.round(props.value * SEGMENTS);
  return (
    <span
      role="meter"
      aria-label={`${props.label} level`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(props.value * 100)}
      className="flex gap-0.5"
    >
      {Array.from({ length: SEGMENTS }, (_, index) => (
        <span
          key={index}
          className={cn("h-1 flex-1 rounded-full", index < lit ? "bg-info" : "bg-muted")}
        />
      ))}
    </span>
  );
}

/** One question to the notes model, answered from the transcript. */
export function MeetingAsk(props: {
  readonly call: Call;
  readonly path: string;
  readonly label: string;
}) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ask = async () => {
    const trimmed = question.trim();
    if (trimmed === "") return;
    setAsking(true);
    setError(null);
    const result = await props.call("POST", props.path, { question: trimmed });
    setAsking(false);
    if (result.ok) {
      const value = result.value;
      const reply =
        typeof value === "object" && value !== null && "answer" in value
          ? (value as { answer: unknown }).answer
          : null;
      setAnswer(typeof reply === "string" ? reply : "The answer was empty. Try again.");
    } else if (result.message !== null) {
      setError(result.message);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void ask();
        }}
      >
        <Input
          aria-label={props.label}
          placeholder={props.label}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
        />
        <Button
          type="submit"
          size="sm"
          variant="outline"
          disabled={asking || question.trim() === ""}
        >
          {asking ? "Asking…" : "Ask"}
        </Button>
      </form>
      {error !== null ? (
        <p role="alert" className="text-sm text-destructive-foreground">
          {error}
        </p>
      ) : null}
      {answer !== null ? (
        <p className="rounded-md bg-muted p-3 text-sm whitespace-pre-wrap" aria-live="polite">
          {answer}
        </p>
      ) : null}
    </div>
  );
}
