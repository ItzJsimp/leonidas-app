import type { EnvironmentId, ThreadContextBreakdownMcpServer, ThreadId } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { LoaderCircleIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "../../lib/utils";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useThreadContextBreakdown } from "../../state/queries";
import { useAtomCommand } from "../../state/use-atom-command";
import { ThreadDetailsSection } from "./ThreadDetailsSection";

const SHOWN = 5;

const STATUS: Record<
  ThreadContextBreakdownMcpServer["status"],
  { readonly dot: string; readonly label: string }
> = {
  connected: { dot: "bg-success", label: "Connected" },
  pending: { dot: "bg-muted-foreground/60", label: "Connecting" },
  "needs-auth": { dot: "bg-warning", label: "Needs login" },
  failed: { dot: "bg-destructive", label: "Failed" },
  disabled: { dot: "bg-muted-foreground/30", label: "Off" },
};

export const needsReconnect = (server: ThreadContextBreakdownMcpServer) =>
  server.status === "failed" || server.status === "needs-auth";

/** Sorts connectors that need action first, then by name. */
export function sortConnectors(
  servers: ReadonlyArray<ThreadContextBreakdownMcpServer>,
): ThreadContextBreakdownMcpServer[] {
  return servers.toSorted(
    (left, right) =>
      Number(needsReconnect(right)) - Number(needsReconnect(left)) ||
      left.name.localeCompare(right.name),
  );
}

/** Connectors (MCP servers) the chat's live session has, with status and Reconnect. */
export function ThreadConnectorsPanel(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const query = useThreadContextBreakdown(props);
  const reconnect = useAtomCommand(orchestrationEnvironment.reconnectThreadMcpServer, {
    label: "connector reconnect",
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const servers = sortConnectors(query.data?.mcpServers ?? []);
  if (servers.length === 0) return null;
  const broken = servers.filter(needsReconnect).length;
  const shown = expanded ? servers : servers.slice(0, SHOWN);

  const runReconnect = async (name: string) => {
    setBusy(name);
    await reconnect({
      environmentId: props.environmentId,
      input: { threadId: props.threadId, serverName: name },
    });
    setBusy(null);
    query.refresh();
  };

  return (
    <ThreadDetailsSection
      headingId="thread-details-connectors-heading"
      title="Connectors"
      actions={
        broken > 0 ? (
          <span className="text-2xs tabular-nums text-muted-foreground">{broken} to reconnect</span>
        ) : null
      }
    >
      <ul className="m-0 flex list-none flex-col gap-0.5 px-2.5 py-0">
        {shown.map((server) => {
          const status = STATUS[server.status];
          return (
            <li key={server.name} className="flex h-7 min-w-0 items-center gap-2 text-xs">
              <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", status.dot)} />
              <span className="min-w-0 flex-1 truncate text-foreground/85">{server.name}</span>
              {needsReconnect(server) ? (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void runReconnect(server.name)}
                  className="flex shrink-0 cursor-pointer items-center gap-1 rounded text-2xs text-muted-foreground transition-colors hover:text-foreground disabled:cursor-default disabled:opacity-60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  {busy === server.name ? (
                    <LoaderCircleIcon aria-hidden className="size-3 animate-spin" />
                  ) : null}
                  Reconnect
                </button>
              ) : (
                <span className="shrink-0 text-2xs text-muted-foreground">{status.label}</span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between gap-2 px-2.5 pt-1 text-2xs text-muted-foreground">
        {servers.length > SHOWN ? (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
            className="cursor-pointer transition-colors hover:text-foreground"
          >
            {expanded ? "Show less" : `Show ${servers.length - SHOWN} more`}
          </button>
        ) : (
          <span />
        )}
        <Link
          to="/settings/agents"
          hash="tools"
          className="transition-colors hover:text-foreground"
        >
          Manage connectors
        </Link>
      </div>
    </ThreadDetailsSection>
  );
}
