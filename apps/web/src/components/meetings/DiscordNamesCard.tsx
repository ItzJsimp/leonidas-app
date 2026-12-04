import type { EnvironmentId } from "@t3tools/contracts";
import {
  AlertCircleIcon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  MessageCircleIcon,
} from "lucide-react";
import { useRef, useState } from "react";

import { ensureLocalApi } from "../../localApi";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog, DialogPopup, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import type { DiscordStatus } from "./meetings.logic";
import { useMeetingsCall } from "./useMeetingsCall";

const PORTAL_URL = "https://discord.com/developers/applications";
const REDIRECT = "http://127.0.0.1";

/**
 * Real names on Discord calls. Optional: without it the voices are split by sound. One button
 * saves the keys and connects. Four states: not set up, waiting for Discord, connected, error.
 */
export function DiscordNamesDialog(props: {
  readonly environmentId: EnvironmentId;
  readonly status: DiscordStatus | null;
  readonly refresh: () => Promise<void>;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup className="sm:max-w-xl">
        <DiscordNamesCard
          environmentId={props.environmentId}
          status={props.status}
          refresh={props.refresh}
        />
      </DialogPopup>
    </Dialog>
  );
}

function DiscordNamesCard(props: {
  readonly environmentId: EnvironmentId;
  readonly status: DiscordStatus | null;
  readonly refresh: () => Promise<void>;
}) {
  const { status, refresh } = props;
  const write = useMeetingsCall(props.environmentId, "discord");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // "Cancel" cannot end the engine's wait, so a result that comes after it is ignored.
  const attempt = useRef(0);

  const saved = status?.configured === true;
  const connected = status?.connected === true;

  const connect = async () => {
    const mine = ++attempt.current;
    setError(null);
    setWaiting(true);
    if (!saved || clientSecret !== "") {
      const put = await write("PUT", "discord", {
        clientId: clientId.trim(),
        ...(clientSecret === "" ? {} : { clientSecret }),
      });
      if (!put.ok) {
        setWaiting(false);
        if (put.message !== null) setError(put.message);
        return;
      }
      setClientSecret("");
    }
    const result = await write("POST", "discord/connect");
    if (mine !== attempt.current) return;
    setWaiting(false);
    if (!result.ok && result.message !== null) setError(result.message);
    await refresh();
  };

  const cancel = () => {
    attempt.current += 1;
    setWaiting(false);
  };

  const remove = async () => {
    const result = await write("DELETE", "discord");
    if (!result.ok && result.message !== null) setError(result.message);
    setClientId("");
    setError(null);
    await refresh();
  };

  const copyRedirect = () =>
    void navigator.clipboard.writeText(REDIRECT).then(
      () => toastManager.add({ type: "success", title: "Redirect copied" }),
      () => setError(`Copy failed. Type ${REDIRECT} in the Discord redirect box.`),
    );

  const canConnect = saved || (clientId.trim() !== "" && clientSecret !== "");
  const showKeys = !connected && !waiting && (!saved || error !== null);

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden
          className="grid size-6 place-items-center rounded-full bg-primary text-primary-foreground"
        >
          <MessageCircleIcon className="size-3.5" />
        </span>
        <DialogTitle>Real names on Discord calls</DialogTitle>
        <Badge variant="outline" size="sm">
          Optional
        </Badge>
      </div>

      {connected ? (
        <>
          <p className="flex items-center gap-2">
            <Badge variant="info" size="lg">
              <CheckIcon aria-hidden />
              Connected
            </Badge>
            {status?.user ? (
              <span>
                as <strong className="font-semibold">{status.user}</strong>
              </span>
            ) : null}
          </p>
          <p className="text-muted-foreground">
            Names show on your next meeting when Discord is ticked.
          </p>
          <div>
            <Button size="sm" variant="ghost" onClick={() => void remove()}>
              Remove Discord app
            </Button>
          </div>
        </>
      ) : waiting ? (
        <>
          <p role="status" className="flex items-center gap-2 font-medium text-info-foreground">
            <Spinner className="size-4" />
            Waiting for Discord
          </p>
          <p className="text-muted-foreground">
            Click Authorize in the Discord window. Leonidas continues by itself.
          </p>
          <div className="flex items-center gap-3">
            <Button size="sm" variant="outline" onClick={cancel}>
              Cancel
            </Button>
            <span className="text-xs text-muted-foreground">
              Nothing is saved until you authorize.
            </span>
          </div>
        </>
      ) : (
        <>
          {error !== null ? (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-md bg-destructive/8 p-3 text-destructive-foreground"
            >
              <AlertCircleIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
              {error}
            </p>
          ) : (
            <p className="text-muted-foreground">
              Discord tells Leonidas who is talking. It needs your own free Discord app. About 2
              minutes.
            </p>
          )}
          {!saved && error === null ? (
            <ol className="flex flex-col gap-2.5">
              <Step n={1} text="Create an app in the Discord developer portal.">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void ensureLocalApi().shell.openExternal(PORTAL_URL)}
                >
                  <ExternalLinkIcon aria-hidden />
                  Open portal
                </Button>
              </Step>
              <Step n={2} text="Under OAuth2, add this redirect.">
                <code className="rounded-md border bg-muted px-2 py-1 font-mono text-xs">
                  {REDIRECT}
                </code>
                <Button size="sm" variant="outline" onClick={copyRedirect}>
                  <CopyIcon aria-hidden />
                  Copy
                </Button>
              </Step>
              <Step n={3} text="Paste the Client ID and secret." />
            </ol>
          ) : null}
          {showKeys ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                aria-label="Discord client ID"
                placeholder="Client ID"
                value={clientId}
                onChange={(event) => setClientId(event.target.value)}
              />
              <Input
                aria-label="Discord client secret"
                type="password"
                placeholder="Client secret"
                autoComplete="off"
                value={clientSecret}
                onChange={(event) => setClientSecret(event.target.value)}
              />
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="sm"
              variant="destructive"
              disabled={!canConnect}
              onClick={() => void connect()}
            >
              {error !== null && saved ? "Connect again" : "Connect Discord"}
            </Button>
            {saved ? (
              <Button size="sm" variant="ghost" onClick={() => void remove()}>
                Remove Discord app
              </Button>
            ) : (
              <span className="text-xs text-muted-foreground">Keys stay on this computer.</span>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Step(props: {
  readonly n: number;
  readonly text: string;
  readonly children?: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-3">
      <span
        aria-hidden
        className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-2xs text-muted-foreground"
      >
        {props.n}
      </span>
      <span className="flex-1">{props.text}</span>
      {props.children}
    </li>
  );
}
