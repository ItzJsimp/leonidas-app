import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ScheduledTask } from "@t3tools/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import { PlayIcon } from "lucide-react";
import * as Schema from "effect/Schema";
import { useMemo, useRef, useState } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useScratchProject } from "../../hooks/useScratchProject";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { sendUsageEvent } from "../../lib/usageAnalytics/sendUsageEvent";
import { userErrorToastFields } from "../../lib/userErrorToast";
import { AIOS_FOLDER_STORAGE_KEY, DEFAULT_AIOS_FOLDER } from "../../onboarding/leonidasSetup.logic";
import { useOnboardingChat } from "../../onboarding/useOnboardingChat";
import {
  applyProviderInstanceSettings,
  deriveProviderInstanceEntries,
  sortProviderInstanceEntries,
} from "../../providerInstances";
import { useProjects } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { fillAi } from "../../teach/guides";
import { useAiName } from "../../teach/useAiName";
import { buildThreadRouteParams } from "../../threadRoutes";
import { useMailboxes } from "../mail/useMail";
import { scheduledTaskDefaultModel } from "../settings/scheduledTasksSettings.logic";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { useActiveAiosWorkspace } from "../workspace/useActiveAiosWorkspace";
import { READY_JOBS, type ReadyJob, scheduledJobInput, webAddress } from "./readyJobs.logic";

function reportFailure(title: string, error: unknown) {
  toastManager.add(stackedThreadToast({ type: "error", title, ...userErrorToastFields(error) }));
}

/** The ready-made start: common jobs, each with Turn on, then "See it work now". */
export function ReadyJobs(props: {
  readonly environmentId: EnvironmentId;
  /** The jobs already saved on this computer, so a job that is on shows as on. */
  readonly tasks: ReadonlyArray<ScheduledTask>;
  readonly onTurnedOn: () => void;
}) {
  const { environmentId } = props;
  const ai = useAiName();
  const settings = useEnvironmentSettings(environmentId);
  const providers = useAtomValue(serverEnvironment.providersValueAtom(environmentId));
  const projects = useProjects();
  const { active } = useActiveAiosWorkspace();
  const { openScratchProject, scratchWorkspaceRootFor } = useScratchProject();
  const { ensureFolderProject } = useOnboardingChat(environmentId);
  const [aiosFolder] = useLocalStorage(AIOS_FOLDER_STORAGE_KEY, DEFAULT_AIOS_FOLDER, Schema.String);
  const mail = useMailboxes();
  const canCreate = useAtomValue(
    serverEnvironment.upsertScheduledTask.permissionAtom(environmentId),
  );
  const upsert = useAtomCommand(serverEnvironment.upsertScheduledTask, {
    label: "ready-made job turn on",
    reportFailure: false,
  });
  const runNow = useAtomCommand(serverEnvironment.runScheduledTaskNow, {
    label: "ready-made job run now",
    reportFailure: false,
  });
  const navigate = useNavigate();
  const entries = useMemo(
    () =>
      sortProviderInstanceEntries(
        applyProviderInstanceSettings(
          deriveProviderInstanceEntries(providers ?? []),
          settings,
          null,
        ),
      ),
    [providers, settings],
  );
  // One job at a time, so a double click never saves two.
  const pending = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  /** The job that could not turn on for want of an AI account. */
  const [noAccount, setNoAccount] = useState<string | null>(null);
  const [addressFor, setAddressFor] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const [badAddress, setBadAddress] = useState(false);
  const mailReady = (mail.data?.mailboxes.length ?? 0) > 0 && mail.data?.agentAccess === true;

  const locked = async (id: string, work: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(id);
    try {
      await work();
    } finally {
      pending.current = false;
      setBusy(null);
    }
  };

  /**
   * Where a job runs. The AIOS folder knows the user's tasks and notes. With none, it runs without
   * a project. A computer that cannot do that gets the AIOS folder as a project.
   */
  const jobProjectId = async () => {
    const aios = active?.status === "ready" ? active.root : null;
    if (aios === null && scratchWorkspaceRootFor(environmentId) !== null) {
      return (await openScratchProject(environmentId, "Could not turn on"))?.id ?? null;
    }
    const folder = await ensureFolderProject(aios ?? aiosFolder);
    if (folder.ok) return folder.projectId;
    reportFailure("Could not turn on", folder.message);
    return null;
  };

  const turnOn = (job: ReadyJob, page: string | null) =>
    locked(job.id, async () => {
      const aiosProject = projects.find(
        (project) =>
          project.environmentId === environmentId && project.workspaceRoot === active?.root,
      );
      const modelSelection = scheduledTaskDefaultModel(settings, aiosProject ?? null, entries);
      if (modelSelection === null) {
        setNoAccount(job.id);
        return;
      }
      setNoAccount(null);
      const projectId = aiosProject?.id ?? (await jobProjectId());
      if (projectId === null) return;
      const result = await upsert({
        environmentId,
        input: scheduledJobInput({
          title: job.name,
          prompt: page === null ? job.prompt : job.prompt.replace("{address}", page),
          schedule: job.schedule,
          projectId,
          modelSelection,
          runtimeMode: settings.defaultRuntimeMode,
        }),
      });
      if (result._tag === "Failure") {
        if (!isAtomCommandInterrupted(result)) {
          reportFailure("Could not turn on", squashAtomCommandFailure(result));
        }
        return;
      }
      sendUsageEvent("job_turned_on");
      setAddressFor(null);
      props.onTurnedOn();
    });

  const seeItWork = (task: ScheduledTask) =>
    locked(task.id, async () => {
      const result = await runNow({ environmentId, input: { id: task.id } });
      if (result._tag === "Failure") {
        if (!isAtomCommandInterrupted(result)) {
          reportFailure("Could not run it", squashAtomCommandFailure(result));
        }
        return;
      }
      const { threadId, task: ran } = result.value;
      if (!threadId) {
        reportFailure("Could not run it", ran.lastRunError ?? "The job did not start a chat.");
        return;
      }
      await navigate({
        to: "/$environmentId/$threadId",
        params: buildThreadRouteParams(scopeThreadRef(environmentId, threadId)),
      });
    });

  const card = (job: ReadyJob) => {
    const task = props.tasks.find((entry) => entry.title === job.name);
    const waitsForMail = job.needsMail === true && !mailReady;
    const mailMissing = waitsForMail && !task && !mail.isPending;
    const asking = addressFor === job.id && !task;
    return (
      <li key={job.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{job.name}</p>
            <p className="text-xs text-muted-foreground">{job.line}</p>
          </div>
          {task ? (
            <span className="shrink-0 text-xs font-medium">{task.enabled ? "On" : "Off"}</span>
          ) : mailMissing ? (
            <Button size="sm" variant="outline" render={<Link to="/mail" />}>
              Connect Mail
            </Button>
          ) : asking ? null : (
            <Button
              size="sm"
              variant="outline"
              aria-label={`Turn on ${job.name}`}
              disabled={!canCreate || providers === null || busy !== null || waitsForMail}
              onClick={() => {
                if (job.needsAddress) setAddressFor(job.id);
                else void turnOn(job, null);
              }}
            >
              Turn on
            </Button>
          )}
        </div>
        {mailMissing ? (
          <p className="text-xs text-muted-foreground">
            Mail is not connected. Connect it and let {fillAi("{ai}", ai)} read it.
          </p>
        ) : null}
        {asking ? (
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const page = webAddress(address);
              setBadAddress(page === null);
              if (page !== null) void turnOn(job, page);
            }}
          >
            <Input
              autoFocus
              aria-label="Web page address"
              placeholder="example.com/prices"
              className="min-w-40 flex-1"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
            <Button type="submit" size="sm" disabled={busy !== null}>
              Turn on
            </Button>
            {badAddress ? (
              <p role="alert" className="w-full text-xs text-destructive">
                Type a web page address, such as example.com.
              </p>
            ) : null}
          </form>
        ) : null}
        {noAccount === job.id ? (
          <p role="alert" className="text-xs">
            This job needs an AI account.{" "}
            <Link to="/settings/providers" className="underline underline-offset-2">
              Connect one
            </Link>
          </p>
        ) : null}
        {task ? (
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            disabled={!canCreate || busy !== null}
            onClick={() => void seeItWork(task)}
          >
            <PlayIcon /> See it work now
          </Button>
        ) : null}
      </li>
    );
  };

  // The bottom room keeps the last button clear of the round Help button.
  return (
    <section aria-label="Ready-made jobs" className="flex flex-col gap-4 pb-16">
      <h2 className="text-base font-semibold">
        {fillAi("What should {ai} do while you are away?", ai)}
      </h2>
      {(["Everyday", "Work"] as const).map((group) => (
        <div key={group} className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold text-muted-foreground">{group}</h3>
          <ul className="grid gap-2 lg:grid-cols-2">
            {READY_JOBS.filter((job) => job.group === group).map(card)}
          </ul>
        </div>
      ))}
    </section>
  );
}
