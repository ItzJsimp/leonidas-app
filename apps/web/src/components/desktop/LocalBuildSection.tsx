import type { DesktopLocalBuild } from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { ThreadId } from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { userErrorToastFields } from "~/lib/userErrorToast";

import { primaryEnvironmentIdAtom } from "../../state/primaryEnvironment";
import { buildThreadRouteParams } from "../../threadRoutes";
import { groupReleaseNotes } from "../desktopUpdate.logic";
import { Button } from "../ui/button";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { useLocalUpdatedStore } from "./LocalUpdatedBar";
import { localChangeLanding, localChangeStatus, orderedLocalNotes } from "./localBuild.logic";

const LABEL_CLASS = "text-3xs font-medium tracking-wider text-muted-foreground uppercase";

function ChangeRow({
  change,
  onOpenChat,
}: {
  readonly change: DesktopLocalBuild["changes"][number];
  readonly onOpenChat: () => void;
}) {
  const [removing, setRemoving] = useState(false);
  const [openedAtMs] = useState(() => Date.now());
  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const navigate = useNavigate();
  const status = localChangeStatus(change);
  const detail = status.problem ? change.error : localChangeLanding(change, openedAtMs);
  const remove = () => {
    setRemoving(true);
    void window.desktopBridge?.removeLocalChange?.(change.id).catch((error: unknown) => {
      setRemoving(false);
      toastManager.add(
        stackedThreadToast({
          type: "error",
          title: "Could not remove the change",
          ...userErrorToastFields(error),
        }),
      );
    });
  };
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-sm break-words">{change.notes[0] ?? change.id}</p>
        <p className="text-xs break-words text-muted-foreground">
          <span className={status.problem ? "text-warning-foreground" : undefined}>
            {status.label}
          </span>
          {detail ? ` · ${detail}` : null}
        </p>
      </div>
      <div className="flex shrink-0 gap-1">
        {change.threadId !== "" && environmentId !== null ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              onOpenChat();
              void navigate({
                to: "/$environmentId/$threadId",
                params: buildThreadRouteParams(
                  scopeThreadRef(environmentId, ThreadId.make(change.threadId)),
                ),
              });
            }}
          >
            Open chat
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          disabled={removing || change.status === "landing"}
          onClick={remove}
        >
          {removing ? "Removing" : "Remove"}
        </Button>
      </div>
    </li>
  );
}

/** The owner's local build at the top of "What's new": approved changes, then the notes. */
export function LocalBuildSection({
  build,
  onOpenChat,
}: {
  readonly build: DesktopLocalBuild;
  readonly onOpenChat: () => void;
}) {
  // An approved change has its own row above the notes.
  const listed = new Set(build.changes.map((change) => `${change.id}:${change.sha}`));
  const applied = useLocalUpdatedStore((store) => store.unread);
  const notes = orderedLocalNotes(build).filter(
    (entry) => !listed.has(entry.id) && !applied.includes(entry.note),
  );
  const fresh = notes.filter((entry) => entry.isNew);
  const groups = groupReleaseNotes((fresh.length > 0 ? fresh : notes).map((entry) => entry.note));
  const badge = { idle: null, building: "Building", ready: "Ready", failed: "Failed" }[build.state];
  return (
    <section aria-label="Local build" className="border-b border-border pb-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        Local build
        {badge ? (
          <span
            className={
              build.state === "ready"
                ? "rounded-full bg-state px-2 py-px text-3xs font-medium text-state-foreground"
                : "text-xs font-normal text-muted-foreground"
            }
          >
            {badge}
          </span>
        ) : null}
      </h3>
      {build.state === "failed" ? (
        <p role="status" className="mt-2 text-sm break-words text-warning-foreground">
          The last build failed. {build.message}
        </p>
      ) : null}
      {applied.length > 0 ? (
        <>
          <h4 className={`mt-3 mb-1.5 ${LABEL_CLASS}`}>In this update</h4>
          <ul className="list-disc space-y-1.5 ps-4 text-sm leading-relaxed marker:text-muted-foreground/60">
            {applied.map((note) => (
              <li key={note} className="ps-1 break-words">
                {note}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {build.changes.length > 0 ? (
        <>
          <h4 className={`mt-3 ${LABEL_CLASS}`}>Approved changes</h4>
          <ul className="divide-y divide-border/50">
            {build.changes.map((change) => (
              <ChangeRow key={change.id} change={change} onOpenChat={onOpenChat} />
            ))}
          </ul>
        </>
      ) : null}
      {groups.length === 0 && build.changes.length === 0 && applied.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Same as the installed release.</p>
      ) : (
        groups.map((group) => (
          <div key={group.title}>
            <h4 className={`mt-3 mb-1.5 ${LABEL_CLASS}`}>{group.title}</h4>
            <ul className="list-disc space-y-1.5 ps-4 text-sm leading-relaxed marker:text-muted-foreground/60">
              {group.items.map((item) => (
                <li key={item} className="ps-1 break-words">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
