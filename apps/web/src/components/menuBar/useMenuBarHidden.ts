import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";

/** Shared by the bar, the Alt key and the Settings switch. */
export function useMenuBarHidden() {
  return useLocalStorage("leonidas:menu-bar-hidden", false, Schema.Boolean);
}
