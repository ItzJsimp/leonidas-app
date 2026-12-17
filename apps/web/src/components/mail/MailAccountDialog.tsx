import type { MailAccountSettings } from "@t3tools/contracts";
import { type FormEvent, type ReactElement, useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";

import { htmlToText } from "./mailHtml";
import { useMailAccountSettings } from "./useMail";

function SettingsForm(props: {
  readonly initial: MailAccountSettings;
  readonly onSave: (input: {
    signature: string;
    vacationOn: boolean;
    vacationSubject: string;
    vacationText: string;
  }) => Promise<string>;
}) {
  const [signature, setSignature] = useState(() => htmlToText(props.initial.signatureHtml));
  const [vacationOn, setVacationOn] = useState(props.initial.vacationOn);
  const [subject, setSubject] = useState(props.initial.vacationSubject);
  const [text, setText] = useState(props.initial.vacationText);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setNotice(
      await props.onSave({ signature, vacationOn, vacationSubject: subject, vacationText: text }),
    );
    setSaving(false);
  };

  return (
    <form onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        Signature
        <Textarea value={signature} onChange={(e) => setSignature(e.target.value)} rows={4} />
      </label>
      <label className="flex items-center justify-between gap-2 text-sm max-md:min-h-11">
        Vacation reply
        <Switch checked={vacationOn} onCheckedChange={setVacationOn} />
      </label>
      {vacationOn ? (
        <>
          <Input
            aria-label="Vacation reply subject"
            placeholder="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
          <Textarea
            aria-label="Vacation reply message"
            placeholder="Message"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
          />
        </>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        {notice ? (
          <p role="status" className="mr-auto text-xs text-muted-foreground">
            {notice}
          </p>
        ) : null}
        <Button type="submit" disabled={saving} className="max-md:h-11">
          Save
        </Button>
      </div>
    </form>
  );
}

/** Gmail's signature and vacation reply for one mailbox. */
export function MailAccountDialog(props: {
  readonly mailbox: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}): ReactElement {
  const settings = useMailAccountSettings(props.open ? props.mailbox : null);
  const data = settings.data;
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>Signature and vacation reply</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          {!data ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : !data.ok || !data.settings ? (
            <p role="status" className="text-sm text-muted-foreground">
              {data.message}
            </p>
          ) : (
            <SettingsForm
              initial={data.settings}
              onSave={async (input) => {
                const result = await settings.save(input);
                if (result.ok) settings.refresh();
                return result.message;
              }}
            />
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
