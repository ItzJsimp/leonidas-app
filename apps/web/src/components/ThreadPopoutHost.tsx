import type { ScopedThreadRef } from "@t3tools/contracts";
import { type NavigateOptions, RouterContextProvider, useRouter } from "@tanstack/react-router";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { ComposerHandleContext } from "../composerHandleContext";
import { OwnerWindowContext } from "../lib/ownerWindow";
import { usePanelAnimationSettings } from "../panelAnimations";
import type { AppRouter } from "../router";
import { useQuietThreadShell } from "../state/entities";
import { useEnvironmentShellStatus } from "../state/shell";
import { useEnvironmentThread } from "../state/threads";
import {
  closeAllThreadPopouts,
  closeThreadPopout,
  revealThreadPopout,
  showQuoteInThreadPopout,
  useThreadPopoutStore,
  type ThreadPopout,
} from "../threadPopoutStore";
import {
  isThreadRoutePathname,
  isThreadRouteSnapshotAuthoritative,
  resolveThreadRouteRenderState,
} from "../threadRoutes";
import type { ChatComposerHandle } from "./chat/ChatComposer";
import { QuitHoldOverlay } from "./QuitHoldOverlay";
import { Button } from "./ui/button";
import { PortalContainerContext } from "./ui/portal-container";

/**
 * The router as a pop-out's chat uses it. The app has one router, and its location is what the
 * main window shows, so a pop-out never follows it. Going somewhere from a pop-out is a request
 * to show that place: in the window of the chat it names, or else in the main window, which
 * comes to the front.
 */
function createPopoutRouter(router: AppRouter): AppRouter {
  const navigate = (options: NavigateOptions) => {
    const location = router.buildLocation(options);
    const target = useThreadPopoutStore
      .getState()
      .popouts.find((popout) => isThreadRoutePathname(location.pathname, popout.threadRef));
    if (target === undefined) {
      void window.desktopBridge?.revealWindow?.();
      return router.navigate(options);
    }
    if (location.hash) {
      showQuoteInThreadPopout(target.threadRef, {
        href: location.href,
        activation: location.state.assistantCitationActivation,
      });
    }
    revealThreadPopout(target.threadRef);
    return Promise.resolve();
  };
  return Object.create(router, { navigate: { value: navigate } });
}

// The system draws this window's title bar, and there is no app rail or menu bar. So the chat
// header keeps no room for them, and the layout buttons sit in that header.
const POPOUT_LAYOUT = {
  "--workspace-controls-height": "var(--workspace-topbar-height)",
  "--workspace-tabs-reserve": "10rem",
  "--workspace-controls-left": "0.75rem",
  "--workspace-controls-right": "0.75rem",
  "--workspace-native-controls-inset": "0.75rem",
  "--workspace-titlebar-content-left": "var(--workspace-gutter-start)",
};

function ThreadPopoutWindow({ popout }: { readonly popout: ThreadPopout }) {
  const { threadRef, ChatView } = popout;
  const router = useRouter();
  const [popoutRouter] = useState(() => createPopoutRouter(router));
  const shell = useQuietThreadShell(threadRef);
  const shellStatus = useEnvironmentShellStatus(threadRef.environmentId);
  // A deleted chat leaves the shell, so its own detail says what happened to it.
  const unlistedDetail = useEnvironmentThread(
    shell === null ? threadRef.environmentId : null,
    shell === null ? threadRef.threadId : null,
  );
  const gone =
    resolveThreadRouteRenderState({
      bootstrapComplete: isThreadRouteSnapshotAuthoritative(shellStatus),
      serverThreadExists: shell !== null,
      serverThreadDeleted: shell?.deletedAt != null,
      unlistedThreadDetail: unlistedDetail,
      draftThreadExists: false,
    }) === "missing";
  useEffect(() => {
    if (gone) closeThreadPopout(threadRef);
  }, [gone, threadRef]);
  const panelAnimations = usePanelAnimationSettings();
  const composerRef = useRef<ChatComposerHandle | null>(null);
  const style = {
    ...POPOUT_LAYOUT,
    "--panel-animation-duration": `${panelAnimations.durationMs}ms`,
  } as CSSProperties;

  if (gone) return null;
  return createPortal(
    <main
      className="flex h-dvh min-h-0 min-w-0 flex-col overflow-hidden bg-background text-foreground"
      data-thread-popout=""
      data-panel-animations={panelAnimations.active ? "true" : "false"}
      style={style}
    >
      {/* React puts a title in the head of the document it draws in: this window's name. */}
      <title>{shell?.title || "Chat"}</title>
      <RouterContextProvider router={popoutRouter}>
        <OwnerWindowContext value={popout.window}>
          <PortalContainerContext value={popout.popups}>
            <ComposerHandleContext value={composerRef}>
              <ChatView
                environmentId={threadRef.environmentId}
                threadId={threadRef.threadId}
                routeKind="server"
                reserveTitleBarControlInset={false}
              />
            </ComposerHandleContext>
          </PortalContainerContext>
        </OwnerWindowContext>
      </RouterContextProvider>
      <QuitHoldOverlay />
    </main>,
    popout.chat,
  );
}

/** Draws each popped-out chat into its window. */
export function ThreadPopoutHost() {
  const popouts = useThreadPopoutStore((state) => state.popouts);
  // Nothing draws into the windows once this host is gone, such as on a page without the shell.
  useEffect(() => closeAllThreadPopouts, []);
  return popouts.map((popout) => <ThreadPopoutWindow key={popout.key} popout={popout} />);
}

/** What the main window shows for a chat that is open in its own window. */
export function PoppedOutThreadState({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-sm text-muted-foreground">This chat is in its own window.</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button size="compact" onClick={() => closeThreadPopout(threadRef)}>
          Bring back here
        </Button>
        <Button size="compact" variant="outline" onClick={() => revealThreadPopout(threadRef)}>
          Show window
        </Button>
      </div>
    </div>
  );
}
