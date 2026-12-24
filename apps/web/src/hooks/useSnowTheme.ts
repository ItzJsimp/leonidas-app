import { useSyncExternalStore } from "react";
import { SNOWFALL_THEME } from "../themePalette";

function subscribe(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme-id"],
  });
  return () => observer.disconnect();
}

/**
 * True while the Snowfall theme is painted. It reads the root element, not the saved choice,
 * because a user can mix two themes, one for light and one for dark.
 */
export function useSnowTheme(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.themeId === SNOWFALL_THEME.id,
    () => false,
  );
}
