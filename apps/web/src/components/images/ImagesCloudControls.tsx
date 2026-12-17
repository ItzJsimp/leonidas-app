import type { ImagesCloudState } from "@t3tools/contracts";
import { useState } from "react";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Popover, PopoverPopup, PopoverTitle, PopoverTrigger } from "../ui/popover";
import { formatUsd } from "./catalog.logic";
import type { ImagesApi } from "./useImagesCatalog";

const usd = formatUsd;
const capText = (value: number | null) => (value === null ? "" : String(value));
/** Empty means no limit. Undefined means the text is not a valid amount. */
const parseCap = (text: string): number | null | undefined => {
  if (text.trim() === "") return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
};

function CloudPanel({ api, cloud }: { readonly api: ImagesApi; readonly cloud: ImagesCloudState }) {
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [day, setDay] = useState(capText(cloud.day.capUsd));
  const [week, setWeek] = useState(capText(cloud.week.capUsd));
  const [month, setMonth] = useState(capText(cloud.month.capUsd));
  const caps = { dayUsd: parseCap(day), weekUsd: parseCap(week), monthUsd: parseCap(month) };
  const capsValid = Object.values(caps).every((value) => value !== undefined);
  const save = (input: Parameters<NonNullable<ImagesApi["setCloud"]>>[0]) => {
    setSaving(true);
    void api.setCloud?.(input).finally(() => setSaving(false));
  };
  const field = (label: string, value: string, set: (text: string) => void) => (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span>{label}</span>
      <Input
        className="w-28"
        type="number"
        min={0}
        step={0.5}
        inputMode="decimal"
        placeholder="No limit"
        value={value}
        onChange={(event) => set(event.target.value)}
      />
    </label>
  );
  return (
    <div className="flex flex-col gap-3">
      <PopoverTitle>Cloud images (OpenRouter)</PopoverTitle>
      <p className="text-xs text-muted-foreground">
        {cloud.openrouterConnected
          ? "Key saved. Cloud models are ready in Models."
          : "No key yet. Paste an OpenRouter key from openrouter.ai/keys to use cloud models."}
      </p>
      <div className="flex items-center gap-2">
        <Input
          type="password"
          autoComplete="off"
          aria-label="OpenRouter key"
          placeholder={cloud.openrouterConnected ? "Paste a new key to replace it" : "sk-or-..."}
          value={key}
          onChange={(event) => setKey(event.target.value)}
        />
        <Button
          size="sm"
          disabled={saving || key.trim() === ""}
          onClick={() => {
            save({ openrouterKey: key.trim() });
            setKey("");
          }}
        >
          Save key
        </Button>
      </div>
      {cloud.openrouterConnected ? (
        <Button
          size="sm"
          variant="outline"
          className="self-start"
          disabled={saving}
          onClick={() => save({ openrouterKey: null })}
        >
          Remove key
        </Button>
      ) : null}
      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <p className="text-xs text-muted-foreground">
          Spent: today {usd(cloud.day.spentUsd)}, this week {usd(cloud.week.spentUsd)}, this month{" "}
          {usd(cloud.month.spentUsd)}. Paid images stop at these limits.
        </p>
        {field("Daily limit (USD)", day, setDay)}
        {field("Weekly limit (USD)", week, setWeek)}
        {field("Monthly limit (USD)", month, setMonth)}
        <Button
          size="sm"
          variant="outline"
          className="self-start"
          disabled={saving || !capsValid}
          onClick={() =>
            save({
              caps: {
                dayUsd: caps.dayUsd ?? null,
                weekUsd: caps.weekUsd ?? null,
                monthUsd: caps.monthUsd ?? null,
              },
            })
          }
        >
          Save limits
        </Button>
      </div>
    </div>
  );
}

const whole = (value: number) => (Number.isInteger(value) ? `$${String(value)}` : usd(value));

/** The spend line in the header (Doop `oUT93hhegy`). It opens the key and limits panel. */
export function ImagesCloudControls({ api }: { readonly api: ImagesApi }) {
  if (!api.setCloud || !api.cloud) return null;
  const { month } = api.cloud;
  const spend =
    month.spentUsd === 0 && month.capUsd === null
      ? "Cloud"
      : month.capUsd === null
        ? `${usd(month.spentUsd)} this month`
        : `${usd(month.spentUsd)} of ${whole(month.capUsd)} this month`;
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={`Cloud images: ${spend}`}
            className="rounded-sm px-1 text-xs whitespace-nowrap text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring pointer-coarse:-my-2.5 pointer-coarse:py-2.5"
          />
        }
      >
        {spend}
      </PopoverTrigger>
      <PopoverPopup className="w-96">
        <CloudPanel api={api} cloud={api.cloud} />
      </PopoverPopup>
    </Popover>
  );
}
