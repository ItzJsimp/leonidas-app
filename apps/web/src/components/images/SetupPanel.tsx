import type { ImageSpendWindow } from "@t3tools/contracts";
import { RefreshCwIcon, SettingsIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { ProgressBar } from "../commandCenter/charts";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Sheet, SheetHeader, SheetPopup, SheetTitle } from "../ui/sheet";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { formatUsd } from "./catalog.logic";
import { capLeft, parseCap } from "./images.logic";
import { AddressField } from "./SetupCard";
import type { ImagesApi } from "./useImagesCatalog";

const GB = 1024 ** 3;
const gb = (bytes: number) => `${Math.round(bytes / GB)} GB`;
const whole = (value: number) => (Number.isInteger(value) ? `$${String(value)}` : formatUsd(value));
const ENGINE_PHASE = {
  "not-installed": "Not installed",
  downloading: "Downloading",
  extracting: "Unpacking",
  ready: "Installed",
  error: "Install failed",
  cancelled: "Install stopped",
} as const;

function Card(props: {
  readonly title: string;
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-card">
      <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <h3 className="text-sm font-semibold">{props.title}</h3>
        {props.aside}
      </header>
      <div className="divide-y">{props.children}</div>
    </section>
  );
}

function Row(props: { readonly children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-3 px-4 py-3">{props.children}</div>;
}

function CapRow(props: {
  readonly label: string;
  readonly window: ImageSpendWindow;
  readonly fallback: number;
  readonly showLeft?: boolean;
  readonly disabled: boolean;
  readonly onSave: (capUsd: number | null) => void;
}) {
  const { capUsd, spentUsd } = props.window;
  const [text, setText] = useState(String(capUsd ?? props.fallback));
  const on = capUsd !== null;
  const value = parseCap(text);
  const left = capLeft(props.window);
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-center gap-3">
        <span className="w-14 text-sm font-medium">{props.label}</span>
        <Input
          className="w-24"
          type="number"
          min={0}
          step={0.5}
          inputMode="decimal"
          aria-label={`${props.label} cap in US dollars`}
          aria-invalid={value === undefined || undefined}
          value={text}
          disabled={props.disabled || !on}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => {
            if (on && value !== undefined && value !== null && value !== capUsd)
              props.onSave(value);
          }}
        />
        {on && props.showLeft && left !== null ? (
          <span className="text-xs text-muted-foreground">{formatUsd(left)} left</span>
        ) : null}
        <Switch
          className="ms-auto"
          aria-label={`${props.label} cap`}
          checked={on}
          disabled={props.disabled || (!on && !value)}
          onCheckedChange={(checked) => props.onSave(checked ? (value ?? props.fallback) : null)}
        />
      </div>
      {on && props.showLeft && capUsd ? (
        <ProgressBar
          percent={Math.min(100, (spentUsd / capUsd) * 100)}
          label={`${props.label} spend`}
        />
      ) : null}
    </div>
  );
}

function SetupBody({
  api,
  onInstall,
}: {
  readonly api: ImagesApi;
  readonly onInstall: () => void;
}) {
  const [key, setKey] = useState("");
  const [saving, setSaving] = useState(false);
  const { hardware, source, setupState, cloud } = api;
  const ready = source.online || setupState?.phase === "ready";
  const save = (input: Parameters<NonNullable<ImagesApi["setCloud"]>>[0]) => {
    setSaving(true);
    void api.setCloud?.(input).finally(() => setSaving(false));
  };
  return (
    <div className="flex flex-col gap-4 overflow-y-auto px-4 pb-6 sm:px-6">
      <Card
        title="This PC"
        aside={
          <Badge variant={ready ? "success" : "warning"}>
            {ready ? "Can make images" : "Not ready"}
          </Badge>
        }
      >
        <Row>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{hardware.gpuName}</p>
            <p className="text-xs text-muted-foreground">
              {gb(hardware.unifiedMemory ? hardware.ramBytes : hardware.vramBytes)}{" "}
              {hardware.unifiedMemory ? "shared memory" : "graphics memory"} ·{" "}
              {gb(hardware.freeDiskBytes)} free
            </p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            disabled={api.checking}
            onClick={() => void api.recheck()}
          >
            {api.checking ? <Spinner /> : <RefreshCwIcon />}
            Check again
          </Button>
        </Row>
        {setupState ? (
          <Row>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Local image engine</p>
              <p className="text-xs text-muted-foreground">
                {ENGINE_PHASE[setupState.phase]}
                {setupState.error ? `: ${setupState.error}` : ""}
              </p>
            </div>
            {setupState.phase === "ready" || !api.setup ? null : (
              <Button size="sm" variant="destructive" onClick={onInstall}>
                Install
              </Button>
            )}
          </Row>
        ) : (
          <div className="px-4 py-3">
            <AddressField baseUrl={source.baseUrl} onSave={api.setBaseUrl} />
          </div>
        )}
      </Card>

      {cloud && api.setCloud ? (
        <>
          <Card title="Cloud">
            <Row>
              <div className="w-28">
                <p className="text-sm font-medium">OpenRouter</p>
                <p className="text-xs text-muted-foreground">Cloud models</p>
              </div>
              <Input
                className="min-w-40 flex-1"
                type="password"
                autoComplete="off"
                aria-label="OpenRouter key"
                placeholder={
                  cloud.openrouterConnected ? "Paste a new key to replace it" : "sk-or-..."
                }
                value={key}
                onChange={(event) => setKey(event.target.value)}
              />
              {key.trim() ? (
                <Button
                  size="sm"
                  disabled={saving}
                  onClick={() => {
                    save({ openrouterKey: key.trim() });
                    setKey("");
                  }}
                >
                  Save
                </Button>
              ) : cloud.openrouterConnected ? (
                <>
                  <Badge variant="success">Connected</Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={saving}
                    onClick={() => save({ openrouterKey: null })}
                  >
                    Remove
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  render={<a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" />}
                >
                  Get a key
                </Button>
              )}
            </Row>
          </Card>

          <Card
            title="Spend caps"
            aside={
              <span className="text-xs text-muted-foreground">
                {formatUsd(cloud.month.spentUsd)} spent this month
              </span>
            }
          >
            <CapRow
              label="Month"
              window={cloud.month}
              fallback={5}
              showLeft
              disabled={saving}
              onSave={(monthUsd) => save({ caps: { monthUsd } })}
            />
            <CapRow
              label="Week"
              window={cloud.week}
              fallback={2}
              disabled={saving}
              onSave={(weekUsd) => save({ caps: { weekUsd } })}
            />
            <CapRow
              label="Day"
              window={cloud.day}
              fallback={0.5}
              disabled={saving}
              onSave={(dayUsd) => save({ caps: { dayUsd } })}
            />
          </Card>
        </>
      ) : null}
    </div>
  );
}

/** The month spend line and the gear in the Images header. Both open Setup (Doop `KHy9iCaXUs`). */
export function ImagesSetupControls(props: {
  readonly api: ImagesApi;
  readonly onInstall: () => void;
}) {
  const [open, setOpen] = useState(false);
  const month = props.api.cloud?.month;
  const spend = !month
    ? null
    : month.capUsd === null
      ? month.spentUsd === 0
        ? null
        : `${formatUsd(month.spentUsd)} this month`
      : `${formatUsd(month.spentUsd)} of ${whole(month.capUsd)} this month`;
  return (
    <>
      {spend ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-sm px-1 text-xs max-sm:hidden whitespace-nowrap text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring pointer-coarse:-my-2.5 pointer-coarse:py-2.5"
        >
          {spend}
        </button>
      ) : null}
      <Button size="icon-sm" variant="ghost" aria-label="Image setup" onClick={() => setOpen(true)}>
        <SettingsIcon />
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetPopup elevated className="w-full sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Image setup</SheetTitle>
          </SheetHeader>
          {open ? (
            <SetupBody
              api={props.api}
              onInstall={() => {
                setOpen(false);
                props.onInstall();
              }}
            />
          ) : null}
        </SheetPopup>
      </Sheet>
    </>
  );
}
