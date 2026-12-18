import { MinusIcon, SignatureIcon } from "lucide-react";
import { type ReactElement, useState } from "react";

import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Switch } from "~/components/ui/switch";

import { useClientSettings, useUpdateClientSettings } from "~/hooks/useSettings";

import { MailAccountDialog } from "./MailAccountDialog";
import { useMailSettings } from "./useMail";

/**
 * Agent access, mailbox removal. Turning access on shows what leaves the
 * computer first, which Google requires before any consent.
 */
export function MailSettings(props: {
  readonly mailbox: string;
  readonly agentAccess: boolean;
  readonly onChanged: () => void;
}): ReactElement {
  const settings = useMailSettings();
  const [asking, setAsking] = useState<"access" | "remove" | null>(null);
  const [notice, setNotice] = useState("");
  const [account, setAccount] = useState(false);
  const notify = useClientSettings((s) => s.mailNotificationsEnabled);
  const updateClientSettings = useUpdateClientSettings();

  const run = async (change: Promise<{ readonly ok: boolean; readonly message: string }>) => {
    setAsking(null);
    const result = await change;
    setNotice(result.ok ? "" : result.message);
    if (result.ok) props.onChanged();
  };

  return (
    <div className="flex flex-col gap-0.5">
      <label className="flex items-center justify-between gap-2 px-2 py-1.5 text-sm text-sidebar-foreground max-md:min-h-11">
        Agent access
        <Switch
          checked={props.agentAccess}
          onCheckedChange={(on) =>
            on ? setAsking("access") : void run(settings.setAgentAccess(false))
          }
        />
      </label>
      <label className="flex items-center justify-between gap-2 px-2 py-1.5 text-sm text-sidebar-foreground max-md:min-h-11">
        New mail alerts
        <Switch
          checked={notify}
          onCheckedChange={(on) => {
            // The browser asks once. The desktop app allows alerts already.
            if (on && typeof Notification !== "undefined" && Notification.permission === "default")
              void Notification.requestPermission();
            void updateClientSettings({ mailNotificationsEnabled: on });
          }}
        />
      </label>
      <Button
        variant="ghost-muted"
        size="compact"
        className="justify-start max-md:h-11"
        onClick={() => setAccount(true)}
      >
        <SignatureIcon aria-hidden /> Signature and vacation
      </Button>
      <MailAccountDialog mailbox={props.mailbox} open={account} onOpenChange={setAccount} />
      <Button
        variant="ghost-muted"
        size="compact"
        className="justify-start max-md:h-11"
        onClick={() => setAsking("remove")}
      >
        <MinusIcon aria-hidden /> Remove mailbox
      </Button>
      {notice ? (
        <p role="status" className="px-2 text-xs text-muted-foreground">
          {notice}
        </p>
      ) : null}
      <AlertDialog
        open={asking !== null}
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {asking === "remove" ? "Remove this mailbox?" : "Let your agents read your mail?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {asking === "remove"
                ? `Leonidas deletes its sign-in and local copy for ${props.mailbox}. Your mail stays in Gmail.`
                : "Agents can read, search, sort and draft mail in every connected mailbox. They cannot send it. The mail an agent reads goes to the AI provider you connected for that chat, under that provider's terms. Leonidas does not use your mail to train models."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" className="max-md:h-11" onClick={() => setAsking(null)}>
              Cancel
            </Button>
            <Button
              className="max-md:h-11"
              onClick={() =>
                void run(
                  asking === "remove"
                    ? settings.removeMailbox(props.mailbox)
                    : settings.setAgentAccess(true),
                )
              }
            >
              {asking === "remove" ? "Remove" : "Allow"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </div>
  );
}
