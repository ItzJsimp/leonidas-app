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
import { ensureLocalApi } from "~/localApi";

import { useMailSettings } from "./useMail";

export const PRIVACY_URL = "https://itzjsimp.github.io/privacy.html";

/**
 * Agent access, mailbox removal and the privacy page. Turning access on shows what leaves the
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

  const run = async (change: Promise<{ readonly ok: boolean; readonly message: string }>) => {
    setAsking(null);
    const result = await change;
    setNotice(result.ok ? "" : result.message);
    if (result.ok) props.onChanged();
  };

  return (
    <div className="mt-auto flex flex-col gap-1">
      <label className="flex items-center justify-between gap-2 px-2 py-1.5 text-sm text-sidebar-foreground max-md:min-h-11">
        Agent access
        <Switch
          checked={props.agentAccess}
          onCheckedChange={(on) =>
            on ? setAsking("access") : void run(settings.setAgentAccess(false))
          }
        />
      </label>
      <Button
        variant="ghost-muted"
        size="compact"
        className="max-md:h-11"
        onClick={() => setAsking("remove")}
      >
        Remove mailbox
      </Button>
      <Button
        variant="ghost-muted"
        size="compact"
        className="max-md:h-11"
        onClick={() => void ensureLocalApi().shell.openExternal(PRIVACY_URL)}
      >
        Privacy policy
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
