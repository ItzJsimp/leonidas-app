import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId, SkillDraft } from "@t3tools/contracts";
import {
  SKILL_JOBS,
  skillFieldsProblem,
  skillMarkdown,
  toSkillName,
} from "@t3tools/shared/skillMarkdown";
import { useId, useState, type FormEvent } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Spinner } from "~/components/ui/spinner";
import { Textarea } from "~/components/ui/textarea";
import { toastManager } from "~/components/ui/toast";
import { Toggle, ToggleGroup } from "~/components/ui/toggle-group";
import { useAtomCommand } from "~/state/use-atom-command";

import { JobIcon } from "./JobIcon";
import { draftSkillCommand, saveSkillCommand } from "./skillQueries";

const EXAMPLES = [
  "Turn meeting notes into tasks",
  "Reply to email in my tone",
  "Check a pull request before merge",
];
/** 44 px tap targets on a phone (`.agents/rules/phone-web.md`). */
const TAP = "max-sm:h-11";

const jobLabel = (job: string) => SKILL_JOBS.find(([id]) => id === job)?.[1] ?? job;
const failureText = (failure: unknown, fallback: string) =>
  failure instanceof Error && failure.message ? failure.message : fallback;

interface Props {
  readonly environmentId: EnvironmentId;
  /** The open project's folder. Null hides "This project". */
  readonly projectRoot: string | null;
  readonly onOpenChange: (open: boolean) => void;
}

/**
 * New skill. One sentence goes to the chat model, which drafts the name, trigger, job and steps.
 * The user reviews the draft, asks for changes or edits it, then saves. "Write it myself" opens
 * the same fields as a form with a live SKILL.md preview. Nothing is written until Save skill.
 */
export function NewSkillDialog(props: Props & { readonly open: boolean }) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup className="sm:max-w-xl">
        {props.open ? <NewSkillFlow {...props} /> : null}
      </DialogPopup>
    </Dialog>
  );
}

const EMPTY: SkillDraft = { name: "", does: "", useWhen: "", job: "", steps: [] };

function NewSkillFlow(props: Props) {
  const requestDraft = useAtomCommand(draftSkillCommand, { reportFailure: false });
  const save = useAtomCommand(saveSkillCommand, { reportFailure: false });
  const [view, setView] = useState<"describe" | "review" | "form">("describe");
  const [request, setRequest] = useState("");
  const [change, setChange] = useState<string | null>(null);
  const [draft, setDraft] = useState<SkillDraft>(EMPTY);
  const [scope, setScope] = useState<"project" | "user">(props.projectRoot ? "project" : "user");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ids = useId();

  const runDraft = async (text: string, current?: SkillDraft) => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    const result = await requestDraft({
      environmentId: props.environmentId,
      input: {
        cwd: props.projectRoot ?? "",
        request: text.trim(),
        ...(current ? { currentDraft: current } : {}),
      },
    });
    setBusy(false);
    if (result._tag === "Success") {
      setDraft(result.value);
      setChange(null);
      setView("review");
      return;
    }
    if (isAtomCommandInterrupted(result)) return;
    setError(failureText(squashAtomCommandFailure(result), "The draft failed. Try again."));
  };

  const problem = skillFieldsProblem(draft);
  const saveSkill = async () => {
    if (problem !== null || busy) return;
    setBusy(true);
    setError(null);
    const result = await save({
      environmentId: props.environmentId,
      input: { cwd: props.projectRoot ?? "", scope, skill: draft },
    });
    setBusy(false);
    if (result._tag === "Success") {
      toastManager.add({
        type: "success",
        title: `Saved ${draft.name}`,
        description: scope === "user" ? "It shows under Made by you." : "It shows in this project.",
      });
      props.onOpenChange(false);
      return;
    }
    if (isAtomCommandInterrupted(result)) return;
    setError(failureText(squashAtomCommandFailure(result), "The skill was not saved. Try again."));
  };

  const errorLine = error ? (
    <p role="alert" className="text-sm text-destructive-foreground">
      {error}
    </p>
  ) : null;

  const saveTo = (
    <div className="flex flex-wrap items-center gap-3">
      <span id={`${ids}-scope`} className="text-sm text-muted-foreground">
        Save to
      </span>
      <ToggleGroup
        aria-labelledby={`${ids}-scope`}
        variant="segmented"
        value={[scope]}
        onValueChange={(next) => {
          if (next[0] === "project" || next[0] === "user") setScope(next[0]);
        }}
      >
        {props.projectRoot ? (
          <Toggle value="project" className={TAP}>
            This project
          </Toggle>
        ) : null}
        <Toggle value="user" className={TAP}>
          All projects
        </Toggle>
      </ToggleGroup>
    </div>
  );

  if (view === "describe") {
    const onSubmit = (event: FormEvent) => {
      event.preventDefault();
      void runDraft(request);
    };
    return (
      <form className="flex min-h-0 flex-col" onSubmit={onSubmit}>
        <DialogHeader>
          <DialogTitle>New skill</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-4">
            <Textarea
              autoFocus
              value={request}
              rows={4}
              aria-label="What should the skill do?"
              placeholder="What should the skill do? For example: every Friday, review my week and plan my top 3."
              onChange={(event) => setRequest(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) onSubmit(event);
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">Try:</span>
              {EXAMPLES.map((example) => (
                <Button
                  key={example}
                  type="button"
                  size="compact"
                  variant="outline"
                  className={TAP}
                  onClick={() => setRequest(example)}
                >
                  {example}
                </Button>
              ))}
            </div>
            {saveTo}
            {errorLine}
          </div>
        </DialogPanel>
        <DialogFooter className="sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            className={TAP}
            onClick={() => {
              setDraft((previous) => ({ ...previous, does: previous.does || request.trim() }));
              setView("form");
            }}
          >
            Write it myself
          </Button>
          <div className="flex gap-2 max-sm:flex-col-reverse">
            <Button
              type="button"
              variant="outline"
              className={TAP}
              onClick={() => props.onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" className={TAP} disabled={!request.trim() || busy}>
              {busy ? <Spinner /> : null}
              {busy ? "Drafting" : "Draft with agent"}
            </Button>
          </div>
        </DialogFooter>
      </form>
    );
  }

  if (view === "review") {
    return (
      <div className="flex min-h-0 flex-col">
        <DialogHeader>
          <DialogTitle>Draft ready</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3">
              <JobIcon job={draft.job} />
              <div className="min-w-0">
                <p className="truncate font-semibold">{draft.name}</p>
                <p className="text-sm text-muted-foreground">{draft.does}</p>
              </div>
            </div>
            <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Job</dt>
              <dd>{jobLabel(draft.job)}</dd>
              <dt className="text-muted-foreground">Loads when</dt>
              <dd>{draft.useWhen}</dd>
            </dl>
            <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-sm">
              {draft.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {saveTo}
            {change !== null ? (
              <form
                className="flex flex-col gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  void runDraft(change, draft);
                }}
              >
                <Textarea
                  autoFocus
                  rows={2}
                  value={change}
                  aria-label="What should change?"
                  placeholder="What should change? For example: add a step that puts the top 3 on my calendar."
                  onChange={(event) => setChange(event.target.value)}
                />
                <Button
                  type="submit"
                  variant="outline"
                  className={`self-end ${TAP}`}
                  disabled={!change.trim() || busy}
                >
                  {busy ? <Spinner /> : null}
                  Redraft
                </Button>
              </form>
            ) : null}
            {errorLine}
          </div>
        </DialogPanel>
        <DialogFooter className="sm:justify-between">
          <Button type="button" variant="ghost" className={TAP} onClick={() => setChange("")}>
            Ask for changes
          </Button>
          <div className="flex gap-2 max-sm:flex-col-reverse">
            <Button type="button" variant="outline" className={TAP} onClick={() => setView("form")}>
              Edit
            </Button>
            <Button
              type="button"
              className={TAP}
              disabled={problem !== null || busy}
              onClick={() => void saveSkill()}
            >
              {busy ? <Spinner /> : null}
              Save skill
            </Button>
          </div>
        </DialogFooter>
      </div>
    );
  }

  const set = (patch: Partial<SkillDraft>) => setDraft((previous) => ({ ...previous, ...patch }));
  return (
    <form
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        void saveSkill();
      }}
    >
      <DialogHeader>
        <DialogTitle>Write a skill</DialogTitle>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm">
            Name
            <Input
              value={draft.name}
              placeholder="weekly-review"
              onChange={(event) =>
                set({ name: toSkillName(event.target.value) || event.target.value.toLowerCase() })
              }
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            What it does
            <Input
              value={draft.does}
              placeholder="Review the week and plan the top 3"
              onChange={(event) => set({ does: event.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            Use when
            <Input
              value={draft.useWhen}
              placeholder="the user says review my week"
              onChange={(event) => set({ useWhen: event.target.value })}
            />
          </label>
          <div className="flex flex-col gap-1.5 text-sm">
            <span id={`${ids}-job`}>Job</span>
            <ToggleGroup
              aria-labelledby={`${ids}-job`}
              variant="segmented"
              className="flex-wrap"
              value={draft.job ? [draft.job] : []}
              onValueChange={(next) => set({ job: next[0] ?? "" })}
            >
              {SKILL_JOBS.map(([id, label]) => (
                <Toggle key={id} value={id} className={TAP}>
                  {label}
                </Toggle>
              ))}
            </ToggleGroup>
          </div>
          <label className="flex flex-col gap-1.5 text-sm">
            Steps, one per line
            <Textarea
              rows={4}
              value={draft.steps.join("\n")}
              placeholder={"List what got done this week\nPick the top 3 for next week"}
              onChange={(event) => set({ steps: event.target.value.split("\n") })}
            />
          </label>
          {saveTo}
          <details open className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">SKILL.md preview</summary>
            <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-muted p-3 text-xs whitespace-pre-wrap">
              {skillMarkdown(draft)}
            </pre>
          </details>
          {problem && draft.name ? (
            <p className="text-sm text-muted-foreground">{problem}</p>
          ) : null}
          {errorLine}
        </div>
      </DialogPanel>
      <DialogFooter className="sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          className={TAP}
          onClick={() => setView(draft.steps.length && draft.useWhen ? "review" : "describe")}
        >
          Back
        </Button>
        <Button type="submit" className={TAP} disabled={problem !== null || busy}>
          {busy ? <Spinner /> : null}
          Save skill
        </Button>
      </DialogFooter>
    </form>
  );
}
