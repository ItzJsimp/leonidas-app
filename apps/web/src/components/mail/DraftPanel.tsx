import type { ReactElement } from "react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Textarea } from "~/components/ui/textarea";

import { useMailCreateDraft, useMailDiscardDraft } from "./useMail";

interface Saved {
  readonly draftId: string;
  readonly body: string;
}

/**
 * Reply draft for one thread (Doop pick A). A draft is saved in the mailbox's Drafts folder and is
 * never sent from here. Editing saves a new draft and then discards the old one.
 */
export function DraftPanel(props: {
  readonly mailbox: string;
  readonly threadId: string;
  readonly to: string;
  readonly subject: string;
}): ReactElement {
  const create = useMailCreateDraft();
  const discard = useMailDiscardDraft();
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState("");
  const [saved, setSaved] = useState<Saved | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const save = async () => {
    setBusy(true);
    setNotice("");
    const result = await create({
      mailbox: props.mailbox,
      threadId: props.threadId,
      to: props.to,
      subject: props.subject,
      body,
    });
    if (!result.ok || !result.draftId) {
      setBusy(false);
      setNotice(result.message);
      return;
    }
    // Keep one draft per thread: drop the one this save replaces.
    if (saved) await discard(props.mailbox, saved.draftId);
    setSaved({ draftId: result.draftId, body });
    setEditing(false);
    setBusy(false);
  };

  const remove = async () => {
    if (!saved) return;
    setBusy(true);
    const result = await discard(props.mailbox, saved.draftId);
    setBusy(false);
    if (!result.ok) {
      setNotice(result.message);
      return;
    }
    setSaved(null);
    setBody("");
    setNotice("");
  };

  if (editing) {
    return (
      <section aria-label="Reply draft" className="m-4 rounded-xl border border-border bg-card p-3">
        <p className="mb-2 text-xs text-muted-foreground">
          To {props.to} · {props.subject}
        </p>
        <Textarea
          aria-label="Reply text"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={6}
          autoFocus
        />
        {notice ? (
          <p role="status" className="mt-2 text-sm text-muted-foreground">
            {notice}
          </p>
        ) : null}
        <div className="mt-2.5 flex gap-2">
          <Button size="compact" disabled={busy || body.trim() === ""} onClick={() => void save()}>
            Save draft
          </Button>
          <Button
            size="compact"
            variant="ghost-muted"
            disabled={busy}
            onClick={() => {
              setEditing(false);
              setNotice("");
              setBody(saved?.body ?? "");
            }}
          >
            Cancel
          </Button>
        </div>
      </section>
    );
  }

  if (saved) {
    return (
      <section aria-label="Reply draft" className="m-4 rounded-xl border border-border bg-card p-3">
        <p className="mb-1.5 text-xs text-muted-foreground">Draft saved in Gmail, not sent</p>
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{saved.body}</p>
        {notice ? (
          <p role="status" className="mt-2 text-sm text-muted-foreground">
            {notice}
          </p>
        ) : null}
        <div className="mt-2.5 flex gap-2">
          <Button size="compact" variant="outline" disabled={busy} onClick={() => setEditing(true)}>
            Edit draft
          </Button>
          <Button
            size="compact"
            variant="ghost-muted"
            disabled={busy}
            onClick={() => void remove()}
          >
            Discard
          </Button>
        </div>
      </section>
    );
  }

  return (
    <div className="px-4 py-3">
      <Button
        size="compact"
        variant="outline"
        disabled={props.to === ""}
        onClick={() => setEditing(true)}
      >
        Write a reply
      </Button>
    </div>
  );
}
