import { settlePromise, squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { DownloadIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";
import { userErrorToastFields } from "~/lib/userErrorToast";
import { useDesktopUpdateState } from "~/state/desktopUpdate";
import {
  getDesktopUpdateActionError,
  getDesktopUpdateDownloadedVersion,
  resolveDesktopUpdateButtonAction,
} from "../desktopUpdate.logic";
import { SidebarMenuItem } from "../ui/sidebar";
import { toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { SidebarUpdateCapsule } from "./SidebarUpdateCapsule";
import { UpdateEverythingDialog } from "./UpdateEverythingDialog";
import { PILL_CLASS } from "./UpdateReadyPill";
import { useUpdateEverythingRun } from "./updateEverythingRun";
import { type ReportLocalUpdateError, useUpdateEverything } from "./useUpdateEverything";

async function installThisApp(reportError: ReportLocalUpdateError): Promise<boolean> {
  const bridge = window.desktopBridge;
  if (!bridge) return false;
  const result = await bridge.installUpdate();
  const error = getDesktopUpdateActionError(result);
  if (error) reportError("Could not install the update", error);
  return !error && result.completed;
}

/**
 * Under Settings while another computer or an AI tool is behind. One press updates them all,
 * and this app too when its own update has already downloaded.
 */
export function UpdateAllPill() {
  const state = useDesktopUpdateState();
  const localVersion =
    state && resolveDesktopUpdateButtonAction(state) === "install"
      ? getDesktopUpdateDownloadedVersion(state)
      : null;
  const everything = useUpdateEverything(localVersion);
  const run = useUpdateEverythingRun();
  const [confirming, setConfirming] = useState(false);

  const start = async () => {
    setConfirming(false);
    const result = await settlePromise(() =>
      everything.run(localVersion ? { installLocal: installThisApp } : {}),
    );
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: "Could not update everything",
        ...userErrorToastFields(squashAtomCommandFailure(result)),
      });
    }
  };

  if (!run && !everything.hasUpdates) return null;

  return (
    <SidebarMenuItem className={cn("flex min-w-0 shrink-0", run && "w-full")}>
      {run ? (
        <SidebarUpdateCapsule
          run={run}
          local={run.localVersion === null ? null : { status: "waiting" }}
          icon={<DownloadIcon aria-hidden className="size-3.5" />}
        />
      ) : (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                className={cn(PILL_CLASS, "cursor-pointer pr-3 pl-2.5")}
                onClick={() => setConfirming(true)}
              />
            }
          >
            <DownloadIcon aria-hidden className="size-3.5" />
            <span className="whitespace-nowrap">Update all</span>
          </TooltipTrigger>
          <TooltipPopup side="top">{everything.summary}</TooltipPopup>
        </Tooltip>
      )}
      <UpdateEverythingDialog
        open={confirming}
        onOpenChange={setConfirming}
        summary={everything.summary}
        lines={everything.lines}
        restarts={everything.restarts}
        skipped={everything.skipped}
        onConfirm={() => void start()}
      />
    </SidebarMenuItem>
  );
}
