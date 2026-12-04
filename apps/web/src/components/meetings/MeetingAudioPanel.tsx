import { useState } from "react";
import { ChevronDownIcon, MicIcon, Volume2Icon } from "lucide-react";

import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { appLogo } from "./appLogos";
import {
  chosenApps,
  type AudioChoice,
  type DiscordStatus,
  type AudioDevice,
  NO_SOURCES,
  type AudioSources,
} from "./meetings.logic";

const SYSTEM_DEFAULT = "default";

/** A round tile with the app's logo, or its first letter when the logo is not known. */
export function AppTile(props: { readonly name: string; readonly className?: string }) {
  const logo = appLogo(props.name);
  return (
    <span
      aria-hidden
      style={logo ? { backgroundColor: logo.color } : undefined}
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded-full text-2xs font-semibold uppercase",
        logo ? "text-white" : "bg-secondary text-secondary-foreground",
        props.className,
      )}
    >
      {logo ? (
        <svg viewBox="0 0 24 24" className="size-3 fill-current">
          <path d={logo.path} />
        </svg>
      ) : (
        props.name.slice(0, 1)
      )}
    </span>
  );
}

/** Mic chip and Audio chip. The Audio chip opens the list of apps a meeting records. */
export function MeetingAudioPanel(props: {
  readonly sources: AudioSources;
  readonly choice: AudioChoice;
  readonly detected: string | null;
  readonly discord: DiscordStatus | null;
  readonly onSetupDiscord: () => void;
  readonly onChange: (choice: AudioChoice) => void;
}) {
  const { sources, choice, detected, discord, onChange } = props;
  const [open, setOpen] = useState(false);
  const apps = chosenApps(choice, detected, sources);
  const all = apps.length === 0;
  // A saved app that is not running now still shows, so the user can see it and clear it.
  const rows = [
    ...[...sources.apps].sort((a, b) => Number(b.playing) - Number(a.playing)),
    ...choice.apps
      .filter((name) => !sources.apps.some((app) => app.name === name))
      .map((name) => ({ name, playing: false })),
  ];
  const isDiscord = (name: string) => name.toLowerCase().includes("discord");
  const namesLine = (
    <p className="text-xs text-muted-foreground">
      {discord?.connected === true
        ? `Speaker names come from Discord${discord.user ? ` (${discord.user})` : ""}.`
        : "Speaker names are off. "}
      {discord?.connected === true ? null : (
        <button
          type="button"
          className="text-info-foreground underline-offset-2 hover:underline"
          onClick={() => {
            // The dialog must not open under the list.
            setOpen(false);
            props.onSetupDiscord();
          }}
        >
          Set up
        </button>
      )}
    </p>
  );

  const toggleApp = (name: string, on: boolean) =>
    onChange({
      ...choice,
      all: false,
      apps: on ? [...choice.apps, name] : choice.apps.filter((app) => app !== name),
    });

  return (
    <>
      <DevicePicker
        chip
        label="Mic"
        devices={sources.mics}
        value={choice.mic}
        onChange={(mic) => onChange({ ...choice, mic })}
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button size="sm" variant="outline" aria-label="Audio for this meeting">
              {apps[0] !== undefined ? <AppTile name={apps[0]} /> : <Volume2Icon aria-hidden />}
              <span className="text-muted-foreground">Audio</span>
              <span className="max-w-56 truncate">
                {apps.length === 0 ? "All computer audio" : apps.join(", ")}
              </span>
              <ChevronDownIcon aria-hidden className="opacity-70" />
            </Button>
          }
        />
        <PopoverPopup align="start" width="lg">
          <div className="flex flex-col gap-4 text-sm">
            <h3 className="font-semibold">Audio for this meeting</h3>
            <section className="flex flex-col gap-1.5">
              <h4 className="text-xs text-muted-foreground">Your mic</h4>
              <DevicePicker
                label="Mic"
                devices={sources.mics}
                value={choice.mic}
                onChange={(mic) => onChange({ ...choice, mic })}
              />
            </section>
            <section className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="text-xs text-muted-foreground">Call audio</h4>
                {sources.perApp ? (
                  <span className="text-xs text-muted-foreground">
                    Only ticked apps are recorded
                  </span>
                ) : null}
              </div>
              {sources === NO_SOURCES ? (
                <p className="text-xs text-muted-foreground">
                  The audio list is not available yet. Recording uses the default mic and all
                  computer audio.
                </p>
              ) : sources.perApp ? (
                <>
                  {rows.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No app is making sound now. Start the call, then open this list again.
                    </p>
                  ) : null}
                  {rows.map((app) => {
                    const detectedNow = app.name === detected && !choice.all;
                    const on = apps.includes(app.name);
                    return (
                      <div key={app.name} className="flex flex-col gap-0.5">
                        <label className="flex items-center gap-2.5 rounded-md py-1.5">
                          <Checkbox
                            checked={on}
                            disabled={detectedNow}
                            onCheckedChange={(next) => toggleApp(app.name, next)}
                          />
                          <AppTile name={app.name} />
                          <span className="flex-1 truncate font-medium">{app.name}</span>
                          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <span
                              aria-hidden
                              className={cn(
                                "size-1.5 rounded-full",
                                detectedNow || app.playing ? "bg-info" : "bg-muted-foreground/40",
                              )}
                            />
                            {detectedNow ? "In a call" : app.playing ? "Playing" : "Not playing"}
                          </span>
                        </label>
                        {isDiscord(app.name) && on ? (
                          <div className="pl-14">{namesLine}</div>
                        ) : null}
                      </div>
                    );
                  })}
                  <label className="mt-1 flex items-center gap-2.5 border-t pt-2.5">
                    <Checkbox
                      checked={all}
                      // With no app ticked the meeting records everything, so the box cannot clear itself.
                      disabled={all}
                      onCheckedChange={() => onChange({ ...choice, all: true })}
                    />
                    <Volume2Icon aria-hidden className="size-5 text-muted-foreground" />
                    <span className="flex-1 font-medium">All computer audio</span>
                    <span className="text-xs text-muted-foreground">Everything you hear</span>
                  </label>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  This version of Windows records all computer audio, not one app. Use Windows 11 to
                  pick apps.
                </p>
              )}
              {all ? (
                <DevicePicker
                  label="Speaker"
                  devices={sources.outputs}
                  value={choice.output}
                  onChange={(output) => onChange({ ...choice, output })}
                />
              ) : null}
              {!rows.some((app) => isDiscord(app.name)) ? namesLine : null}
            </section>
            <p className="flex justify-between text-xs text-muted-foreground">
              <span>Saved for your next meeting.</span>
              <span>Updates while this is open</span>
            </p>
          </div>
        </PopoverPopup>
      </Popover>
    </>
  );
}

function DevicePicker(props: {
  readonly label: string;
  /** Show as a toolbar chip: icon, "Mic", then the device name. */
  readonly chip?: boolean;
  readonly devices: readonly AudioDevice[];
  readonly value: string | null;
  readonly onChange: (id: string | null) => void;
}) {
  const current = props.devices.find((device) => device.id === props.value);
  return (
    <Select
      value={current?.id ?? SYSTEM_DEFAULT}
      onValueChange={(id) => props.onChange(id === SYSTEM_DEFAULT || id === null ? null : id)}
    >
      <SelectTrigger
        size="sm"
        aria-label={props.label}
        className={props.chip ? "w-auto min-w-0" : undefined}
      >
        {props.chip ? <MicIcon aria-hidden className="size-4" /> : null}
        {props.chip ? <span className="text-muted-foreground">{props.label}</span> : null}
        <SelectValue>{current?.name ?? `Windows default ${props.label.toLowerCase()}`}</SelectValue>
      </SelectTrigger>
      <SelectPopup>
        <SelectItem value={SYSTEM_DEFAULT}>Windows default {props.label.toLowerCase()}</SelectItem>
        {props.devices.map((device) => (
          <SelectItem key={device.id} value={device.id}>
            {device.name}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}
