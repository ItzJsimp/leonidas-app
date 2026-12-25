import type { ScopedThreadRef } from "@t3tools/contracts";

import { toastManager } from "./components/ui/toast";
import { useRightPanelStore } from "./rightPanelStore";
import { openThreadPopout } from "./threadPopoutStore";
import { userErrorToastFields } from "./lib/userErrorToast";

/** Opens the chat in its own window. A failure leaves the chat where it is and says so. */
export function popOutThread(threadRef: ScopedThreadRef): void {
  const reportFailure = (error?: unknown) => {
    toastManager.add({
      type: "error",
      title: "Could not open the chat window",
      ...(error === undefined ? {} : userErrorToastFields(error)),
    });
  };
  void openThreadPopout(threadRef, () => import("./components/threadPopoutChat")).then((opened) => {
    if (!opened) return reportFailure();
    // The new window is narrow, so an open side panel would cover the chat.
    useRightPanelStore.getState().close(threadRef);
  }, reportFailure);
}
