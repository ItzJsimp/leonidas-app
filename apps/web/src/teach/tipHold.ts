import { useEffect } from "react";
import { create } from "zustand";

/** How many teaching windows are open. A right-time tip waits, so only one shows at a time. */
export const useTipHoldStore = create<{ readonly holds: number }>(() => ({ holds: 0 }));

export function useHoldTips(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    useTipHoldStore.setState((state) => ({ holds: state.holds + 1 }));
    return () => useTipHoldStore.setState((state) => ({ holds: state.holds - 1 }));
  }, [active]);
}
