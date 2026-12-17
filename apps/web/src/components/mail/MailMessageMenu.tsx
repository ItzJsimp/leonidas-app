import type {
  MailFilterAction,
  MailLabelView,
  MailThreadMessageView,
  MailUserChangeAction,
} from "@t3tools/contracts";
import {
  BanIcon,
  CodeIcon,
  DownloadIcon,
  FilterIcon,
  ForwardIcon,
  LanguagesIcon,
  MailIcon,
  MoreVerticalIcon,
  OctagonAlertIcon,
  PrinterIcon,
  ReplyIcon,
  ShieldAlertIcon,
  TagIcon,
  Trash2Icon,
} from "lucide-react";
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
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  Menu,
  MenuCheckboxItem,
  MenuItem,
  MenuItemLabel,
  MenuPopup,
  MenuSeparator,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
} from "~/components/ui/menu";
import { ensureLocalApi } from "~/localApi";

import { htmlToText, toMailDocument } from "./mailHtml";
import { formatMailFull, senderLabel } from "./mail.logic";
import { useMailTools } from "./useMail";

const FILTERS: ReadonlyArray<{ readonly action: MailFilterAction; readonly label: string }> = [
  { action: "archive", label: "Skip the inbox" },
  { action: "read", label: "Mark as read" },
  { action: "star", label: "Star it" },
  { action: "important", label: "Always mark it as important" },
  { action: "trash", label: "Delete it" },
];

const textOf = (m: MailThreadMessageView): string =>
  (m.bodyHtml && htmlToText(m.bodyHtml)) || m.bodyText || m.snippet;

const fileName = (subject: string): string =>
  `${
    subject
      .replaceAll(/[^\w -]+/g, "")
      .trim()
      .slice(0, 80) || "message"
  }.eml`;

/** Saves a file through the browser download, which the app turns into a save. */
export function download(content: string | Blob, name: string) {
  const url = URL.createObjectURL(
    typeof content === "string" ? new Blob([content], { type: "message/rfc822" }) : content,
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Prints one message from a hidden frame, so the app around it stays off the page. */
function printMessage(subject: string, m: MailThreadMessageView) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;";
  frame.srcdoc = m.bodyHtml
    ? toMailDocument(m.bodyHtml, true).document
    : "<!doctype html><body style='font:14px/1.5 system-ui,sans-serif;white-space:pre-wrap'></body>";
  frame.addEventListener("load", () => {
    const doc = frame.contentDocument;
    if (!doc?.body) return;
    const head = doc.createElement("div");
    head.style.cssText = "font:13px system-ui,sans-serif;margin-bottom:16px;";
    for (const line of [
      subject,
      `From: ${senderLabel(m.fromName, m.fromAddress)} <${m.fromAddress}>`,
      `To: ${m.to}`,
      formatMailFull(m.date),
    ]) {
      const row = doc.createElement("div");
      row.textContent = line;
      head.append(row);
    }
    if (!m.bodyHtml) doc.body.textContent = m.bodyText || m.snippet;
    doc.body.prepend(head);
    frame.contentWindow?.print();
    frame.remove();
  });
  document.body.append(frame);
}

/** The three-dot menu on one message, with the Block, Filter and Show original windows. */
export function MessageMenu(props: {
  readonly mailbox: string;
  readonly subject: string;
  readonly m: MailThreadMessageView;
  readonly labels: ReadonlyArray<MailLabelView>;
  readonly onReply: () => void;
  readonly onForward: () => void;
  /** One change on this message. `leave` returns to the list afterwards. */
  readonly onChange: (action: MailUserChangeAction, label?: string, leave?: boolean) => void;
  readonly onNotice: (text: string) => void;
}): ReactElement {
  const { m } = props;
  const tools = useMailTools();
  const [open, setOpen] = useState<"block" | "filter" | "original" | null>(null);
  const [raw, setRaw] = useState<string | null>(null);
  const important = m.labelIds.includes("IMPORTANT");
  const userLabels = props.labels.filter((l) => l.kind === "user");
  const sender = senderLabel(m.fromName, m.fromAddress);

  const loadRaw = async (): Promise<string | null> => {
    if (raw !== null) return raw;
    const result = await tools.original(props.mailbox, m.id);
    if (!result.ok) {
      props.onNotice(result.message);
      return null;
    }
    setRaw(result.raw);
    return result.raw;
  };

  const filter = async (action: MailFilterAction) => {
    setOpen(null);
    const result = await tools.createFilter(props.mailbox, m.fromAddress, action);
    props.onNotice(
      result.ok
        ? action === "trash"
          ? `Blocked ${m.fromAddress}. New mail from them goes to Trash.`
          : "Filter made."
        : result.message,
    );
    if (result.ok && action === "trash") props.onChange("spam", undefined, true);
  };

  const translate = () => {
    const url = new URL("https://translate.google.com/");
    url.search = new URLSearchParams({
      sl: "auto",
      tl: navigator.language.split("-")[0] ?? "en",
      op: "translate",
      // Google Translate takes about 5,000 characters in a link.
      text: textOf(m).slice(0, 4500),
    }).toString();
    void ensureLocalApi().shell.openExternal(url.toString());
  };

  return (
    <>
      <Menu>
        <MenuTrigger
          render={
            <Button
              variant="ghost-muted"
              size="icon"
              aria-label="More"
              className="max-md:size-11"
            />
          }
        >
          <MoreVerticalIcon aria-hidden className="size-4" />
        </MenuTrigger>
        <MenuPopup align="end" className="min-w-56">
          <MenuItem onClick={props.onReply}>
            <ReplyIcon aria-hidden /> Reply
          </MenuItem>
          <MenuItem onClick={props.onForward}>
            <ForwardIcon aria-hidden /> Forward
          </MenuItem>
          <MenuItem onClick={() => props.onChange("trash", undefined, true)}>
            <Trash2Icon aria-hidden /> Delete this message
          </MenuItem>
          <MenuItem onClick={() => props.onChange("unread", undefined, true)}>
            <MailIcon aria-hidden /> Mark as unread
          </MenuItem>
          <MenuItem onClick={() => props.onChange(important ? "unimportant" : "important")}>
            <TagIcon aria-hidden /> {important ? "Mark as not important" : "Mark as important"}
          </MenuItem>
          <MenuSub>
            <MenuSubTrigger>
              <TagIcon aria-hidden />
              <MenuItemLabel>Label as</MenuItemLabel>
            </MenuSubTrigger>
            <MenuSubPopup>
              {userLabels.length === 0 ? (
                <MenuItem disabled>No labels yet. Use + next to Labels.</MenuItem>
              ) : (
                userLabels.map((l) => (
                  <MenuCheckboxItem
                    key={l.id}
                    checked={m.labelIds.includes(l.id)}
                    onCheckedChange={(on) => props.onChange(on ? "label" : "unlabel", l.name)}
                  >
                    {l.name}
                  </MenuCheckboxItem>
                ))
              )}
            </MenuSubPopup>
          </MenuSub>
          <MenuSeparator />
          <MenuItem onClick={() => setOpen("block")}>
            <BanIcon aria-hidden /> Block "{sender}"
          </MenuItem>
          <MenuItem onClick={() => props.onChange("spam", undefined, true)}>
            <OctagonAlertIcon aria-hidden /> Report spam
          </MenuItem>
          <MenuItem
            onClick={() => {
              props.onChange("spam", undefined, true);
              props.onNotice("Moved to Spam. Gmail has no phishing report for apps.");
            }}
          >
            <ShieldAlertIcon aria-hidden /> Report phishing
          </MenuItem>
          <MenuItem onClick={() => setOpen("filter")}>
            <FilterIcon aria-hidden /> Filter messages like this
          </MenuItem>
          <MenuSeparator />
          <MenuItem onClick={translate}>
            <LanguagesIcon aria-hidden /> Translate
          </MenuItem>
          <MenuItem onClick={() => printMessage(props.subject, m)}>
            <PrinterIcon aria-hidden /> Print
          </MenuItem>
          <MenuItem
            onClick={() =>
              void loadRaw().then((text) => {
                if (text !== null) download(text, fileName(props.subject));
              })
            }
          >
            <DownloadIcon aria-hidden /> Download message
          </MenuItem>
          <MenuItem
            onClick={() => {
              setOpen("original");
              void loadRaw();
            }}
          >
            <CodeIcon aria-hidden /> Show original
          </MenuItem>
        </MenuPopup>
      </Menu>

      <AlertDialog open={open === "block"} onOpenChange={(o) => (o ? undefined : setOpen(null))}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Block {m.fromAddress}?</AlertDialogTitle>
            <AlertDialogDescription>
              New mail from this sender goes to Trash. This message moves to Spam.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" className="max-md:h-11" onClick={() => setOpen(null)}>
              Cancel
            </Button>
            <Button className="max-md:h-11" onClick={() => void filter("trash")}>
              Block
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>

      <Dialog open={open === "filter"} onOpenChange={(o) => (o ? undefined : setOpen(null))}>
        <DialogPopup className="max-w-sm">
          <DialogHeader>
            <DialogTitle>New mail from {m.fromAddress}</DialogTitle>
            <DialogDescription>Pick what Gmail does with it.</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-1.5">
              {FILTERS.map((f) => (
                <Button
                  key={f.action}
                  variant="outline"
                  className="justify-start max-md:h-11"
                  onClick={() => void filter(f.action)}
                >
                  {f.label}
                </Button>
              ))}
            </div>
          </DialogPanel>
        </DialogPopup>
      </Dialog>

      <Dialog open={open === "original"} onOpenChange={(o) => (o ? undefined : setOpen(null))}>
        <DialogPopup className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Original message</DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-2">
              <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-all rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs">
                {raw ?? "Loading..."}
              </pre>
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  disabled={raw === null}
                  onClick={() => void navigator.clipboard.writeText(raw ?? "")}
                >
                  Copy to clipboard
                </Button>
                <Button
                  disabled={raw === null}
                  onClick={() => download(raw ?? "", fileName(props.subject))}
                >
                  Download
                </Button>
              </div>
            </div>
          </DialogPanel>
        </DialogPopup>
      </Dialog>
    </>
  );
}
