import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useProjectsFirst } from "../projectChat/useProjectChat";

/**
 * Shared by the bar, the Alt key and the Settings switch. While projects come first, the menu button
 * of the main column holds the menus, so the bar starts hidden and has a choice of its own.
 */
export function useMenuBarHidden() {
  const projectsFirst = useProjectsFirst();
  return useLocalStorage(
    projectsFirst ? "leonidas:menu-bar-hidden:column" : "leonidas:menu-bar-hidden",
    projectsFirst,
    Schema.Boolean,
  );
}
