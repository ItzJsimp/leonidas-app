import { useAtomValue } from "@effect/atom-react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { DutiesDryRunResult, DutiesStatusResult, EnvironmentId } from "@t3tools/contracts";
import { useId, useState } from "react";

import { PlayIcon } from "lucide-react";

import { DryRunDialog } from "~/components/taskBoard/PracticeDryRunDialog";
import { useDutiesStatus } from "~/components/taskBoard/dutyRuns";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Spinner } from "~/components/ui/spinner";
import { Switch } from "~/components/ui/switch";
import { dutiesConfigure, dutiesDryRun, dutiesSetPaused } from "~/state/duties";
import { primaryServerProvidersAtom } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import {
  configureInput,
  draftFromStatus,
  draftProblem,
  DUTY_STAGES,
  dryRunLines,
  engineOptions,
  type DutyDraft,
} from "./dutyEditor.logic";
import { dutyStatusLine } from "./dutyStatus.logic";

const AUTONOMY = [
  { value: "stop-at-review", label: "Stop at review" },
  { value: "full-finish", label: "Full finish" },
] as const;

function Pick(props: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly items: ReadonlyArray<{ readonly value: string; readonly label: string }>;
  readonly onChange: (value: string) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={props.id} className="font-medium">
        {props.label}
      </label>
      <Select
        value={props.value}
        items={props.items as Array<{ value: string; label: string }>}
        onValueChange={(next) => {
          if (typeof next === "string") props.onChange(next);
        }}
      >
        <SelectTrigger id={props.id} size="sm">
          <SelectValue />
        </SelectTrigger>
        <SelectPopup alignItemWithTrigger={false}>
          {props.items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
    </div>
  );
}

function Field(props: {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly placeholder: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={props.id} className="text-xs text-muted-foreground">
        {props.label}
      </label>
      <Input
        id={props.id}
        value={props.value}
        inputMode="numeric"
        placeholder={props.placeholder}
        onChange={(event) => props.onChange(event.target.value)}
      />
    </div>
  );
}

/** The saved Duty and brakes for one agent. Rendered once the status has loaded. */
function DutyForm(props: {
  readonly environmentId: EnvironmentId;
  readonly agentId: string;
  readonly status: DutiesStatusResult;
  readonly onSaved: () => void;
}) {
  const { agentId } = props;
  const ids = useId();
  const configure = useAtomCommand(dutiesConfigure, { reportFailure: false });
  const dryRun = useAtomCommand(dutiesDryRun, { reportFailure: false });
  const setPaused = useAtomCommand(dutiesSetPaused, { reportFailure: false });
  const providers = useAtomValue(primaryServerProvidersAtom);
  const [saved, setSaved] = useState(() => draftFromStatus(agentId, props.status));
  const [draft, setDraft] = useState<DutyDraft>(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replay, setReplay] = useState<DutiesDryRunResult | null>(null);
  const problem = draftProblem(draft);
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (patch: Partial<DutyDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const engines = engineOptions(providers);
  const engineItems = engines.some((item) => item.value === draft.engine)
    ? engines
    : [...engines, { value: draft.engine, label: `${draft.engine} (not connected)` }];

  const save = async (next: DutyDraft) => {
    if (draftProblem(next) !== null) return;
    setBusy(true);
    setError(null);
    const result = await configure({
      environmentId: props.environmentId,
      input: configureInput(agentId, next),
    });
    setBusy(false);
    if (result._tag === "Success") {
      setSaved(next);
      setDraft(next);
      return props.onSaved();
    }
    if (isAtomCommandInterrupted(result)) return;
    squashAtomCommandFailure(result);
    setError("The Duty did not save. Try again.");
  };

  const runDry = async () => {
    setError(null);
    const result = await dryRun({
      environmentId: props.environmentId,
      input: { duty: configureInput(agentId, draft).duty },
    });
    if (result._tag === "Success") return setReplay(result.value);
    if (!isAtomCommandInterrupted(result)) setError("The dry run did not work. Try again.");
  };

  const line = dutyStatusLine(props.status, agentId);

  return (
    <form
      className="flex flex-col gap-4 text-sm"
      aria-label={`Duty for ${agentId}`}
      onSubmit={(event) => {
        event.preventDefault();
        void save(draft);
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-medium">Duty</h3>
          {props.status.enabled ? null : (
            <p className="text-xs text-muted-foreground">{props.status.reason}</p>
          )}
        </div>
        <label className="flex items-center gap-2">
          On duty
          <Switch
            size="sm"
            checked={draft.onDuty}
            disabled={busy || problem !== null || !props.status.enabled}
            aria-label={`${agentId} on duty`}
            onCheckedChange={(onDuty) => {
              const next = { ...draft, onDuty };
              setDraft(next);
              void save(next);
            }}
          />
        </label>
      </div>

      {line === null ? null : (
        <p className="text-xs text-muted-foreground" role="status">
          {line}
        </p>
      )}

      <label className="flex items-center justify-between gap-3">
        Pause all agents
        <Switch
          size="sm"
          checked={props.status.paused}
          disabled={!props.status.enabled}
          aria-label="Pause all agents"
          onCheckedChange={(paused) => {
            void setPaused({ environmentId: props.environmentId, input: { paused } }).then(
              props.onSaved,
            );
          }}
        />
      </label>

      <div className="grid gap-3 sm:grid-cols-3">
        <Pick
          id={`${ids}-stage`}
          label="Stage"
          value={draft.stage}
          items={DUTY_STAGES}
          onChange={(stage) => set({ stage })}
        />
        <Pick
          id={`${ids}-autonomy`}
          label="Autonomy"
          value={draft.autonomy}
          items={AUTONOMY}
          onChange={(autonomy) => set({ autonomy: autonomy as DutyDraft["autonomy"] })}
        />
        <Pick
          id={`${ids}-engine`}
          label="Engine"
          value={draft.engine}
          items={engineItems}
          onChange={(engine) => set({ engine })}
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="font-medium">Brakes</legend>
        <p className="text-xs text-muted-foreground">
          Shared by every agent on duty. Leave a box empty to turn that brake off.
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field
            id={`${ids}-reserve`}
            label="Quota reserve (%)"
            value={draft.quotaReservePercent}
            placeholder="Off"
            onChange={(quotaReservePercent) => set({ quotaReservePercent })}
          />
          <Field
            id={`${ids}-dollars`}
            label="Daily dollar cap ($)"
            value={draft.dollarCap}
            placeholder="Off"
            onChange={(dollarCap) => set({ dollarCap })}
          />
          <Field
            id={`${ids}-from`}
            label="Runs from (hour)"
            value={draft.awayFrom}
            placeholder="Any time"
            onChange={(awayFrom) => set({ awayFrom })}
          />
          <Field
            id={`${ids}-to`}
            label="Runs until (hour)"
            value={draft.awayTo}
            placeholder="Any time"
            onChange={(awayTo) => set({ awayTo })}
          />
        </div>
        <div className="max-w-40">
          <Field
            id={`${ids}-parallel`}
            label="Runs at once (1 to 8)"
            value={draft.parallelCap}
            placeholder="6"
            onChange={(parallelCap) => set({ parallelCap })}
          />
        </div>
      </fieldset>

      {problem === null ? null : (
        <p role="alert" className="rounded-md bg-warning/10 px-3 py-2">
          {problem}
        </p>
      )}
      {error === null ? null : (
        <p role="alert" className="rounded-md bg-destructive/8 px-3 py-2">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={busy || !changed || problem !== null}>
          {busy ? <Spinner /> : null}
          Save Duty
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={problem !== null}
          onClick={() => void runDry()}
        >
          <PlayIcon />
          Dry run
        </Button>
      </div>

      <DryRunDialog
        open={replay !== null}
        title="Dry run: no AI was started"
        description="This replays the Duty on your finished cards. Nothing was run, claimed or changed."
        onClose={() => setReplay(null)}
      >
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {(replay === null ? [] : dryRunLines(replay)).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </DryRunDialog>
    </form>
  );
}

/** Puts an agent on duty: the Stage it owns, how far it may finish, its engine and the brakes. */
export function DutyEditor(props: {
  readonly environmentId: EnvironmentId;
  readonly agentId: string;
}) {
  const status = useDutiesStatus();
  if (status.data === null) return null;
  // The agent's saved Duty seeds the form once; a later poll must not overwrite typing.
  return (
    <DutyForm
      key={props.agentId}
      environmentId={props.environmentId}
      agentId={props.agentId}
      status={status.data}
      onSaved={status.refresh}
    />
  );
}
