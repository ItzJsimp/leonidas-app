import { useNavigate } from "@tanstack/react-router";
import { SquarePenIcon } from "lucide-react";

import ThreadSidebar from "~/components/Sidebar";
import { Sidebar } from "~/components/ui/sidebar";
import { useHandleNewThread } from "~/hooks/useHandleNewThread";
import { startNewThreadFromContext } from "~/lib/chatThreadActions";

/** Starts a chat in the current project. Without a project, the start page explains how to begin. */
function usePhoneNewChat() {
  const navigate = useNavigate();
  const { activeDraftThread, activeThread, defaultProjectRef, handleNewThread } =
    useHandleNewThread();
  return async () => {
    const started = await startNewThreadFromContext({
      activeDraftThread,
      activeThread: activeThread ?? undefined,
      defaultProjectRef,
      handleNewThread,
    });
    if (!started) void navigate({ to: "/" });
  };
}

/** The phone header's right-hand New chat button (the bell's place; the menu badge shows alerts). */
export function PhoneNewChatButton() {
  const startChat = usePhoneNewChat();
  return (
    <button
      type="button"
      aria-label="New chat"
      onClick={() => void startChat()}
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-foreground outline-hidden hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [-webkit-app-region:no-drag]"
    >
      <SquarePenIcon aria-hidden className="size-4.5" />
    </button>
  );
}

/**
 * The drawer's chat list is the desktop list: projects, branches, account icons, search and the
 * Display options (group by, sort by). A fixed height lets its own list scroll inside the drawer.
 */
export function PhoneChatList() {
  return (
    <div className="mt-2 overflow-hidden rounded-lg border border-border [&_[data-sidebar-nav-block]]:hidden">
      <Sidebar collapsible="none" role="navigation" aria-label="Chats" className="h-[65dvh] w-full">
        <ThreadSidebar embedded />
      </Sidebar>
    </div>
  );
}
