import { useState } from "react";

import { useSentEventLog } from "../../lib/usageAnalytics/sentEventLog";
import { useUsageAnalyticsStore } from "../../lib/usageAnalytics/usageAnalyticsStore";
import { Button } from "../ui/button";
import { SettingsRow } from "./settingsLayout";

function time(at: number): string {
  return new Date(at).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

/** Settings, General: shows every event this launch sent, and forgets this install on request. */
export function UsageDataViewer() {
  const entries = useSentEventLog((state) => state.entries);
  const deleteMyData = useUsageAnalyticsStore((state) => state.deleteMyData);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deletedId, setDeletedId] = useState<string | null>(null);

  return (
    <>
      <SettingsRow
        title="What was sent this session"
        description={
          entries.length === 0
            ? "Nothing has been sent since the app opened."
            : `${entries.length} events, shown exactly as they left. Closing the app empties this list.`
        }
        control={
          <Button
            size="sm"
            variant="outline"
            disabled={entries.length === 0}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? "Hide" : "Show"}
          </Button>
        }
      />
      {open && entries.length > 0 ? (
        <ol
          aria-label="Events sent this session"
          className="max-h-64 overflow-auto rounded-md border p-2 font-mono text-xs"
        >
          {[...entries].toReversed().map((entry, index) => (
            <li key={`${entry.at}-${index}`} className="break-words py-1">
              <span className="text-muted-foreground">{time(entry.at)}</span> {entry.name}{" "}
              {Object.entries(entry.properties)
                .map(([key, value]) => `${key}=${String(value)}`)
                .join(" ")}
            </li>
          ))}
        </ol>
      ) : null}
      <SettingsRow
        title="Delete my data"
        description={
          deletedId === null
            ? "Gives this install a new random ID and clears its history here. Your Yes and No answers stay."
            : `Done on this computer. To remove the numbers already sent under the old ID, send ${deletedId} with Send feedback.`
        }
        control={
          deletedId !== null ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => void navigator.clipboard?.writeText(deletedId)}
            >
              Copy old ID
            </Button>
          ) : confirming ? (
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => {
                  setDeletedId(deleteMyData());
                  useSentEventLog.getState().clear();
                  setConfirming(false);
                }}
              >
                Yes, delete
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setConfirming(true)}>
              Delete my data
            </Button>
          )
        }
      />
    </>
  );
}
