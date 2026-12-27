import { useAtomValue } from "@effect/atom-react";
import { useEffect, useRef } from "react";

import { useStableCallback } from "../../hooks/useStableCallback";
import { sendUsageEvent } from "../../lib/usageAnalytics/sendUsageEvent";
import {
  useDesktopUpdateState,
  useUpdateDetailsStore,
  useUpdatePreferencesStore,
} from "../../state/desktopUpdate";
import { primaryEnvironmentIdAtom } from "../../state/primaryEnvironment";
import { serverEnvironment } from "../../state/server";
import { runningThreadCountAtom } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { installDesktopUpdate } from "../desktopUpdate.actions";
import {
  getDesktopUpdateDownloadedVersion,
  shouldInstallAutomatically,
} from "../desktopUpdate.logic";
import { LocalBuildCoordinator } from "./LocalBuildCoordinator";
import { LocalUpdatedBar } from "./LocalUpdatedBar";
import { noteRestartCommands, restartHoldStep } from "./restartHold";
import { UpdateDetailsDialogHost } from "./UpdateDetailsDialog";
import { UpdatedNoticeBar } from "./UpdatedNoticeBar";
import { fetchLatestReleaseWhatsNew, onWhatsNewPreviewRequested } from "./whatsNewPreview";

const AUTO_INSTALL_CHECK_MS = 30_000;

/**
 * Desktop only. Updates download and install on their own: when no AI work and no
 * background command runs and the person has been away a while, or when the app quits (the main process does that). This component shows
 * nothing by itself. The rail pill, the details window and the "Updated" bar do the talking.
 */
export function DesktopUpdateCoordinator() {
  const state = useDesktopUpdateState();
  const runningCount = useAtomValue(runningThreadCountAtom);
  const autoUpdateWhenSafe = useUpdatePreferencesStore((store) => store.autoUpdateWhenSafe);
  const showDetails = useUpdateDetailsStore((store) => store.show);
  const runningCountRef = useRef(runningCount);
  useEffect(() => {
    runningCountRef.current = runningCount;
  }, [runningCount]);

  // The main process installs on quit only while automatic updates are on.
  useEffect(() => {
    void Promise.resolve(window.desktopBridge?.setAutoInstall(autoUpdateWhenSafe)).catch(() => {});
  }, [autoUpdateWhenSafe]);

  // Settings > System > Preview opens the same window with the newest notes.
  useEffect(
    () =>
      onWhatsNewPreviewRequested(() => {
        void fetchLatestReleaseWhatsNew().then(({ version }) => {
          if (version) showDetails({ since: null, through: version });
        });
      }),
    [showDetails],
  );

  const downloadedVersion =
    state?.status === "downloaded" ? getDesktopUpdateDownloadedVersion(state) : null;
  const readyKey = downloadedVersion;
  const reportedVersionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!downloadedVersion || reportedVersionRef.current === downloadedVersion) return;
    reportedVersionRef.current = downloadedVersion;
    sendUsageEvent("update_downloaded");
  }, [downloadedVersion]);

  const lastInputAtRef = useRef(0);
  useEffect(() => {
    lastInputAtRef.current = Date.now();
    const markActive = () => {
      lastInputAtRef.current = Date.now();
    };
    const events = ["pointerdown", "keydown", "wheel"] as const;
    for (const name of events) window.addEventListener(name, markActive, { passive: true });
    return () => {
      for (const name of events) window.removeEventListener(name, markActive);
    };
  }, []);

  const environmentId = useAtomValue(primaryEnvironmentIdAtom);
  const restartPause = useAtomCommand(serverEnvironment.restartPause, { reportFailure: false });
  /** True while a background command runs that the install would stop. */
  const isHeldByCommand = useStableCallback(async () => {
    if (environmentId === null) return false;
    const result = await restartPause({ environmentId, input: { action: "status" } });
    const commands = result._tag === "Success" ? (result.value.commands ?? []) : [];
    const hold = noteRestartCommands(commands, Date.now());
    return restartHoldStep({ ...hold, approved: false }) !== "go";
  });
  const installedVersionRef = useRef<string | null>(null);
  useEffect(() => {
    if (!readyKey || !autoUpdateWhenSafe) return;
    let live = true;
    const canInstall = () =>
      installedVersionRef.current !== readyKey &&
      shouldInstallAutomatically({
        enabled: true,
        hasDownloadedUpdate: true,
        runningCount: runningCountRef.current,
        idleMs: Date.now() - lastInputAtRef.current,
      });
    const check = async () => {
      // Checked again after the server answers: the person may be back by then.
      if (!canInstall() || (await isHeldByCommand()) || !live || !canInstall()) return;
      // One try per version. A failure turns the pill amber, and a click tries again.
      installedVersionRef.current = readyKey;
      void installDesktopUpdate();
    };
    const timer = window.setInterval(() => void check(), AUTO_INSTALL_CHECK_MS);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [readyKey, autoUpdateWhenSafe, isHeldByCommand]);

  return (
    <>
      <UpdateDetailsDialogHost />
      <UpdatedNoticeBar />
      <LocalBuildCoordinator />
      <LocalUpdatedBar />
    </>
  );
}
