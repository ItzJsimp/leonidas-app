import { MinusIcon, Trash2Icon, XIcon } from "lucide-react";
import {
  type KeyboardEvent,
  type ReactElement,
  type Ref,
  useEffect,
  useRef,
  useState,
} from "react";

import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

import { IconAction } from "./MailList";
import {
  applyRecipient,
  type ComposeFields,
  type MailContact,
  recipientSuggestions,
} from "./mail.logic";

const FIELD =
  "w-full min-w-0 border-b border-border bg-transparent py-2.5 text-sm outline-hidden placeholder:text-placeholder max-md:min-h-11";

/** A recipient box that suggests recent people for the address being typed. */
function RecipientInput({
  ref,
  ...props
}: {
  readonly ref?: Ref<HTMLInputElement>;
  readonly id: string;
  readonly value: string;
  readonly contacts: ReadonlyArray<MailContact>;
  readonly onChange: (value: string) => void;
}) {
  const [active, setActive] = useState(0);
  const [closed, setClosed] = useState(false);
  const matches = closed ? [] : recipientSuggestions(props.value, props.contacts);
  const open = matches.length > 0;
  const pick = (address: string) => {
    props.onChange(applyRecipient(props.value, address));
    setActive(0);
  };
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!open) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((at) => (at + step + matches.length) % matches.length);
    } else if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      pick(matches[Math.min(active, matches.length - 1)]!.address);
    } else if (event.key === "Escape") {
      event.stopPropagation();
      setClosed(true);
    }
  };
  return (
    <div className="relative min-w-0 flex-1">
      <input
        id={props.id}
        ref={ref}
        value={props.value}
        role="combobox"
        aria-expanded={open}
        aria-controls={`${props.id}-list`}
        aria-autocomplete="list"
        onChange={(e) => {
          setClosed(false);
          setActive(0);
          props.onChange(e.target.value);
        }}
        onKeyDown={onKey}
        onBlur={() => setClosed(true)}
        className={FIELD}
        inputMode="email"
        autoComplete="off"
      />
      {open ? (
        <ul
          id={`${props.id}-list`}
          role="listbox"
          className="absolute inset-x-0 top-full z-10 overflow-hidden rounded-lg border border-border bg-popover py-1 shadow-lg"
        >
          {matches.map((c, at) => (
            <li
              key={c.address}
              role="option"
              aria-selected={at === active}
              // Keeps focus in the box, so blur does not close the list before the click.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(c.address)}
              className={cn(
                "flex cursor-pointer flex-col px-3 py-1.5 text-sm max-md:min-h-11",
                at === active && "bg-accent",
              )}
            >
              {c.name ? <span className="truncate">{c.name}</span> : null}
              <span className="truncate text-xs text-muted-foreground">{c.address}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * The floating compose window (Doop frame "Mail · C"). On a phone it fills the screen. Send hands
 * the fields back, and the caller holds them for the Undo window before anything leaves.
 */
export function ComposeWindow(props: {
  readonly initial: ComposeFields;
  /** A reason the last send failed, shown above the buttons. */
  readonly notice: string;
  readonly onSend: (fields: ComposeFields) => void;
  readonly onClose: () => void;
  /** Recent people for the To and Cc suggestions. */
  readonly contacts: ReadonlyArray<MailContact>;
}): ReactElement {
  const [fields, setFields] = useState(props.initial);
  const [showCc, setShowCc] = useState(props.initial.cc !== "");
  const [minimized, setMinimized] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  const isReply = props.initial.threadId !== undefined;

  // A reply starts in the text, a new message in the recipient box.
  useEffect(() => {
    const target = isReply ? body.current : first.current;
    target?.focus();
    if (isReply) target?.setSelectionRange(0, 0);
  }, [isReply]);

  const set = (key: "to" | "cc" | "subject" | "body") => (value: string) =>
    setFields((prev) => ({ ...prev, [key]: value }));
  const dirty = fields.body.trim() !== "" && fields.body !== props.initial.body;
  const close = () => (dirty ? setConfirming(true) : props.onClose());
  const title = fields.subject.trim() === "" ? "New message" : fields.subject;

  return (
    <section
      aria-label="Compose"
      className={cn(
        "absolute z-30 flex flex-col overflow-hidden border border-border bg-card shadow-lg max-md:inset-x-0 max-md:bottom-0 max-md:top-12 md:bottom-0 md:right-6 md:w-[460px] md:rounded-t-xl",
        !minimized && "md:h-[460px]",
      )}
    >
      <header className="flex items-center gap-1 border-b border-border px-4 py-1.5">
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h2>
        <IconAction
          label={minimized ? "Expand" : "Minimize"}
          onClick={() => setMinimized(!minimized)}
        >
          <MinusIcon aria-hidden className="size-4" />
        </IconAction>
        <IconAction label="Close" onClick={close}>
          <XIcon aria-hidden className="size-4" />
        </IconAction>
      </header>
      {minimized ? null : (
        <>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4">
            <div className="flex items-baseline gap-2">
              <label htmlFor="mail-to" className="w-6 text-sm text-muted-foreground">
                To
              </label>
              <RecipientInput
                id="mail-to"
                ref={first}
                value={fields.to}
                contacts={props.contacts}
                onChange={set("to")}
              />
              {showCc ? null : (
                <Button
                  size="compact"
                  variant="ghost-muted"
                  className="max-md:h-11"
                  onClick={() => setShowCc(true)}
                >
                  Cc
                </Button>
              )}
            </div>
            {showCc ? (
              <div className="flex items-baseline gap-2">
                <label htmlFor="mail-cc" className="w-6 text-sm text-muted-foreground">
                  Cc
                </label>
                <RecipientInput
                  id="mail-cc"
                  value={fields.cc}
                  contacts={props.contacts}
                  onChange={set("cc")}
                />
              </div>
            ) : null}
            <input
              aria-label="Subject"
              placeholder="Subject"
              value={fields.subject}
              onChange={(e) => set("subject")(e.target.value)}
              className={FIELD}
            />
            <textarea
              ref={body}
              aria-label="Message"
              value={fields.body}
              onChange={(e) => set("body")(e.target.value)}
              className="min-h-40 flex-1 resize-none bg-transparent py-3 text-sm outline-hidden"
            />
          </div>
          {props.notice || props.initial.hint ? (
            <p role="status" className="px-4 pb-1 text-xs text-muted-foreground">
              {props.notice || props.initial.hint}
            </p>
          ) : null}
          {confirming ? (
            <footer className="flex items-center gap-2 border-t border-border px-4 py-2.5">
              <span className="flex-1 text-sm">Discard this message?</span>
              <Button
                variant="outline"
                className="max-md:h-11"
                onClick={() => setConfirming(false)}
              >
                Keep writing
              </Button>
              <Button variant="destructive" className="max-md:h-11" onClick={props.onClose}>
                Discard
              </Button>
            </footer>
          ) : (
            <footer className="flex items-center gap-2 border-t border-border px-4 py-2.5">
              <Button
                className="max-md:h-11"
                disabled={fields.to.trim() === ""}
                onClick={() => props.onSend(fields)}
              >
                Send
              </Button>
              <span className="flex-1" />
              <IconAction label="Discard" onClick={close}>
                <Trash2Icon aria-hidden className="size-4" />
              </IconAction>
            </footer>
          )}
        </>
      )}
    </section>
  );
}
