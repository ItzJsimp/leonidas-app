import type { EnvironmentId } from "@t3tools/contracts";
import { useEffect, useState } from "react";

import { Input } from "../ui/input";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { parseBufferPrefs, type BufferMode, type BufferPrefs } from "./meetings.logic";
import { useMeetingsCall } from "./useMeetingsCall";

/** Replay buffer: when it records, and how many minutes it keeps. Saved at once, no Save step. */
export function BufferCard(props: { readonly environmentId: EnvironmentId }) {
  const call = useMeetingsCall(props.environmentId);
  const [prefs, setPrefs] = useState<BufferPrefs | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void call("GET", "buffer/settings").then((result) => {
      if (result.ok) setPrefs(parseBufferPrefs(result.value));
    });
  }, [call]);

  const save = async (next: BufferPrefs) => {
    setError(null);
    const result = await call("PUT", "buffer/settings", next);
    if (result.ok) setPrefs(parseBufferPrefs(result.value));
    else if (result.message !== null) setError(result.message);
  };

  if (prefs === null) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <span className="font-medium">Replay buffer</span>
      <ToggleGroup
        aria-label="Replay buffer"
        variant="segmented"
        value={[prefs.mode]}
        onValueChange={(next) => {
          const mode = next[0] as BufferMode | undefined;
          if (mode !== undefined) void save({ ...prefs, mode });
        }}
      >
        <Toggle value="off">Off</Toggle>
        <Toggle value="ask">Ask on calls</Toggle>
        <Toggle value="always">Always on</Toggle>
      </ToggleGroup>
      <label className="flex items-center gap-2 text-muted-foreground">
        <Input
          aria-label="Minutes to keep"
          type="number"
          min={1}
          max={120}
          size="sm"
          className="w-20"
          defaultValue={prefs.windowMin}
          key={prefs.windowMin}
          onBlur={(event) => {
            const minutes = Number(event.target.value);
            if (Number.isFinite(minutes) && minutes !== prefs.windowMin) {
              void save({ ...prefs, windowMin: minutes });
            }
          }}
        />
        min
      </label>
      <p className="basis-full text-muted-foreground">
        {prefs.mode === "always"
          ? "Always on: Leonidas keeps the last minutes of every call. Hover the pill at the top of the screen to record."
          : prefs.mode === "ask"
            ? "Ask on calls: Leonidas asks when it detects a call. Choose Always on to skip the question and keep the buffer ready."
            : "Off: Leonidas never keeps a buffer."}
      </p>
      {error !== null ? (
        <p role="alert" className="text-destructive-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
}
