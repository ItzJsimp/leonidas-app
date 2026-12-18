import type { ThreadId } from "@t3tools/contracts";
import { XIcon } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "~/components/ui/menu";

import { fillAi, guideName, type GuideQuestion } from "./guides";
import { findAnswer, guideText, pageGuide, suggestions } from "./help";
import { useHelpActions, useHelpLocation } from "./helpActions";
import { useAiName } from "./useAiName";

export type HelpMode = "instant" | "online" | "local" | "plan";

const MODES = [
  { id: "instant", name: "Instant answers", note: "Free. No sign-in. Works offline." },
  { id: "online", name: "Free online AI", note: "Free. One sign-in." },
  { id: "local", name: "AI on this PC", note: "Free. One large download." },
  { id: "plan", name: "My AI plan", note: "Deep answers. Uses your plan." },
] as const satisfies ReadonlyArray<{ id: HelpMode; name: string; note: string }>;

type Settings = "/settings/providers" | "/settings/models";

interface Reply {
  readonly text: string;
  readonly target?: string;
  /** Offer the user's own AI plan for this question. Nothing is sent before the click. */
  readonly offerPlan?: boolean;
  readonly settings?: Settings;
  readonly threadId?: ThreadId;
}

interface Message {
  readonly id: number;
  readonly page: string;
  readonly question: string;
  readonly reply: Reply | null;
}

const RING_MS = 3000;
const MAX_MESSAGES = 30;

export default function HelpPanel({
  mode,
  onModeChange,
  onClose,
}: {
  readonly mode: HelpMode;
  readonly onModeChange: (mode: HelpMode) => void;
  readonly onClose: (returnFocus: boolean) => void;
}) {
  const { pathname, onChat } = useHelpLocation();
  const actions = useHelpActions();
  const ai = useAiName();
  const guide = pageGuide(pathname, onChat);
  const page = guide?.id ?? "";
  const pageName = guide ? guideName(guide, ai) : "This page";
  const [draft, setDraft] = useState("");
  const [allMessages, setMessages] = useState<ReadonlyArray<Message>>([]);
  // A new page starts a new chat. The old one comes back with its page.
  const messages = allMessages.filter((message) => message.page === page);
  const nextId = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const newest = useRef<HTMLDivElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);
  // Keep the newest message in view when it appears and again when its answer arrives.
  useEffect(() => {
    if (allMessages.length > 0) newest.current?.scrollIntoView({ block: "nearest" });
  }, [allMessages]);
  const add = (question: string, reply: Reply | null) => {
    const id = nextId.current++;
    // The cap keeps a window that stays open all day small.
    setMessages((list) => [...list.slice(1 - MAX_MESSAGES), { id, page, question, reply }]);
    return id;
  };
  const answer = (id: number, reply: Reply) =>
    setMessages((list) => list.map((item) => (item.id === id ? { ...item, reply } : item)));

  const ready = (question: string, found: GuideQuestion) =>
    add(question, {
      text: fillAi(found.answer, ai),
      ...(found.target ? { target: found.target } : {}),
    });

  const askPlan = async (question: string, id: number = add(question, null)) => {
    answer(id, { text: "Starting a chat..." });
    const result = await actions.askPlan(
      question,
      [
        "I have a question about a page of the Leonidas app.",
        `Page: ${pageName}`,
        `Guide text:\n${fillAi(guideText(guide), ai)}`,
        `Question: ${question}`,
      ].join("\n\n"),
    );
    answer(
      id,
      result.ok
        ? { text: "Your question is in a new chat.", threadId: result.threadId }
        : { text: result.message, ...(result.noAi ? { settings: "/settings/providers" } : {}) },
    );
  };

  const askFree = async (question: string, free: "online" | "local") => {
    const id = add(question, null);
    const result = await actions.askFree({
      mode: free,
      question,
      page: pageName,
      guide: fillAi(guideText(guide), ai).slice(0, 4000),
    });
    if (result.status === "answered" && result.answer) answer(id, { text: result.answer });
    else if (result.status !== "not-set-up") {
      answer(id, { text: "No answer came back. Try again.", offerPlan: true });
    } else if (free === "online") {
      answer(id, { text: "Free online AI is not set up yet.", settings: "/settings/providers" });
    } else {
      answer(id, { text: "This PC has no AI model yet.", settings: "/settings/models" });
    }
  };

  const send = (event: FormEvent) => {
    event.preventDefault();
    const question = draft.trim();
    if (!question) return;
    setDraft("");
    if (mode === "plan") void askPlan(question);
    else if (mode !== "instant") void askFree(question, mode);
    else {
      const found = findAnswer(question, guide);
      if (found) ready(question, found);
      else add(question, { text: "I have no ready answer for that.", offerPlan: true });
    }
  };

  const showWhere = (target: string) => {
    const element = document.querySelector<HTMLElement>(target);
    if (!element) {
      add("Show me where", { text: "It is not on screen. Open the page, then try again." });
      return;
    }
    onClose(false);
    element.scrollIntoView({ block: "nearest" });
    element.focus({ preventScroll: true });
    element.dataset.guideRing = "true";
    setTimeout(() => delete element.dataset.guideRing, RING_MS);
  };

  const current = MODES.find((entry) => entry.id === mode)!;

  return (
    <section
      role="dialog"
      aria-label="Help chat"
      className="leo-help leo-help-panel z-30 flex flex-col overflow-hidden rounded-xl border border-border bg-popover text-sm text-popover-foreground shadow-lg/20"
      onKeyDown={(event) => {
        // The mode menu is a portal. It closes itself on Esc.
        if (event.key !== "Escape" || !event.currentTarget.contains(event.target as Node)) return;
        event.preventDefault();
        event.stopPropagation();
        onClose(true);
      }}
    >
      <header className="flex items-center gap-2 border-b border-border py-1.5 ps-3 pe-1.5">
        <span className="font-semibold">Help</span>
        <span className="min-w-0 flex-1 truncate text-muted-foreground">{pageName}</span>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="Close help"
          onClick={() => onClose(true)}
        >
          <XIcon />
        </Button>
      </header>
      <div aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3">
        <div className="flex flex-wrap gap-1.5">
          {suggestions(guide).map((item) => (
            <Button
              key={item.question}
              size="xs"
              variant="outline"
              onClick={() => ready(item.question, item)}
            >
              {item.question}
            </Button>
          ))}
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              onClose(false);
              actions.startTour();
            }}
          >
            Take the tour again
          </Button>
        </div>
        {messages.map(({ id, question, reply }) => (
          <div
            key={id}
            ref={id === messages.at(-1)!.id ? newest : undefined}
            className="flex flex-col items-start gap-1.5"
          >
            <p className="max-w-[85%] self-end rounded-lg bg-secondary px-2.5 py-1.5 text-secondary-foreground wrap-anywhere">
              {question}
            </p>
            <p className="whitespace-pre-wrap wrap-anywhere">{reply?.text ?? "Thinking..."}</p>
            {reply?.target ? (
              <Button size="xs" variant="outline" onClick={() => showWhere(reply.target!)}>
                Show me where
              </Button>
            ) : null}
            {reply?.offerPlan ? (
              <Button size="xs" variant="outline" onClick={() => void askPlan(question, id)}>
                Use my AI plan for this
              </Button>
            ) : null}
            {reply?.settings ? (
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  onClose(false);
                  actions.openSettings(reply.settings!);
                }}
              >
                Set it up
              </Button>
            ) : null}
            {reply?.threadId ? (
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  onClose(false);
                  actions.openChat(reply.threadId!);
                }}
              >
                Open the chat
              </Button>
            ) : null}
          </div>
        ))}
      </div>
      <form onSubmit={send} className="flex flex-col gap-1.5 border-t border-border p-2">
        <Input
          ref={input}
          aria-label="Ask about this page"
          placeholder="Ask about this page"
          autoComplete="off"
          maxLength={500}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="flex items-center justify-between gap-2">
          <Menu>
            <MenuTrigger
              render={
                <Button size="xs" variant="ghost" aria-label={`Answers from: ${current.name}`} />
              }
            >
              {current.name}
            </MenuTrigger>
            <MenuPopup align="start" side="top">
              <MenuRadioGroup value={mode} onValueChange={(next) => onModeChange(next as HelpMode)}>
                {MODES.map((entry) => (
                  <MenuRadioItem key={entry.id} value={entry.id} closeOnClick>
                    <span className="flex flex-col">
                      {entry.name}
                      <span className="text-xs text-muted-foreground">{entry.note}</span>
                    </span>
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuPopup>
          </Menu>
          <Button size="xs" type="submit" disabled={!draft.trim()}>
            Send
          </Button>
        </div>
      </form>
    </section>
  );
}
