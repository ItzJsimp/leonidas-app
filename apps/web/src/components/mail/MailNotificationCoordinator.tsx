import type { MailSummaryView } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { addReplacingToast } from "~/components/ui/replacingToast";
import { toastManager } from "~/components/ui/toast";
import { getClientSettings, useClientSettings } from "~/hooks/useSettings";
import { isInNotificationQuietHours } from "~/threadNotifications";

import { newUnread, senderLabel } from "./mail.logic";
import { requestMailOpen } from "./mailOpenRequest";
import { useMailboxes, useMailList } from "./useMail";

/** A check with nothing new costs one small Gmail request. */
const CHECK_MS = 60_000;
/** More new mail than this at once shows one summary card. */
const MAX_CARDS = 3;

function MailboxWatcher({ mailbox }: { readonly mailbox: string }) {
  const navigate = useNavigate();
  // The same inbox query as the Mail tab, so the two share one cache.
  const inbox = useMailList(mailbox, "");
  const seen = useRef<Set<string> | null>(null);
  const { refresh } = inbox;

  useEffect(() => {
    const timer = setInterval(refresh, CHECK_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const messages = inbox.data?.ok ? inbox.data.messages : null;
  useEffect(() => {
    if (messages === null) return;
    const result = newUnread(seen.current, messages);
    seen.current = result.seen;
    if (result.fresh.length > 0) announce(result.fresh);

    function announce(fresh: ReadonlyArray<MailSummaryView>) {
      const open = (threadId?: string) => {
        window.focus();
        if (threadId) requestMailOpen({ mailbox, threadId });
        void navigate({ to: "/mail" });
      };
      const settings = getClientSettings();
      const cards =
        fresh.length > MAX_CARDS
          ? [{ title: `${fresh.length} new emails`, body: mailbox, threadId: undefined }]
          : fresh.map((m) => ({
              title: senderLabel(m.fromName, m.fromAddress),
              body: [m.subject || "(no subject)", m.snippet].filter(Boolean).join("\n"),
              threadId: m.threadId,
            }));
      if (document.hasFocus()) {
        // The window is in front: an in-app card, never a system alert.
        const last = cards.at(-1)!;
        const id = addReplacingToast("mail.new", (count) => ({
          type: "info",
          title: count > 1 ? `${count} new emails` : last.title,
          description: last.body.split("\n")[0],
          actionProps: {
            children: "Open",
            onClick: () => {
              toastManager.close(id);
              open(last.threadId);
            },
          },
        }));
        return;
      }
      // The Mail switch is the consent. The chat alert mode, off by default, does not apply.
      if (
        isInNotificationQuietHours(settings) ||
        typeof Notification === "undefined" ||
        Notification.permission !== "granted"
      )
        return;
      for (const card of cards) {
        try {
          const notification = new Notification(card.title, {
            body: card.body,
            tag: `mail:${mailbox}:${card.threadId ?? "summary"}`,
          });
          notification.addEventListener("click", () => {
            notification.close();
            open(card.threadId);
          });
        } catch {
          // Some browsers expose Notification but refuse to show it.
        }
      }
    }
  }, [messages, mailbox, navigate]);

  return null;
}

/** Watches each connected inbox while the person has mail notifications on. */
export function MailNotificationCoordinator() {
  const enabled = useClientSettings((settings) => settings.mailNotificationsEnabled);
  return enabled ? <MailboxWatchers /> : null;
}

function MailboxWatchers() {
  const boxes = useMailboxes();
  return (
    <>
      {boxes.data?.mailboxes.map((box) => (
        <MailboxWatcher key={box.address} mailbox={box.address} />
      ))}
    </>
  );
}
