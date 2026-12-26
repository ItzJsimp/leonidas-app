import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { create } from "zustand";

import type { HelpMode } from "./HelpPanel";
import { useHoldTips } from "./tipHold";

// The chat, its text match and its actions load on the first open.
const HelpPanel = lazy(() => import("./HelpPanel"));

const useHelpOpen = create<{ readonly open: boolean }>(() => ({ open: false }));
const setOpen = (open: boolean) => useHelpOpen.setState({ open });
/** Opens the Help window from another place, such as the profile menu. */
export const openHelp = () => setOpen(true);

/** The round ? at the bottom right of each page. */
export function HelpButton() {
  const open = useHelpOpen((state) => state.open);
  const [mode, setMode] = useState<HelpMode>("instant");
  const button = useRef<HTMLButtonElement>(null);
  useHoldTips(open);
  // The window goes away with its button, so a later one starts closed.
  useEffect(() => () => setOpen(false), []);
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label="Help"
        hidden={open}
        onClick={() => setOpen(true)}
        className="leo-help z-30 size-10 cursor-pointer rounded-full bg-foreground text-base font-bold text-background shadow-lg/20 hover:bg-foreground/85 focus-visible:outline-2 focus-visible:outline-ring"
      >
        ?
      </button>
      {open ? (
        <Suspense fallback={null}>
          <HelpPanel
            mode={mode}
            onModeChange={setMode}
            onClose={(returnFocus) => {
              // The button is hidden while the window is open, so show it before the focus.
              flushSync(() => setOpen(false));
              if (returnFocus) button.current?.focus();
            }}
          />
        </Suspense>
      ) : null}
    </>
  );
}
