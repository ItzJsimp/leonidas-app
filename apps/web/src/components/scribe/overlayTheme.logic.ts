import { getThemeColorVariable, type ThemeColorRole } from "~/themePalette";

/** Each overlay color in the engine and the app theme role it comes from. */
const OVERLAY_ROLES = {
  surface: "surfaceOverlay",
  text: "text",
  muted: "textMuted",
  state: "accent",
  onState: "accentForeground",
  action: "messageAction",
  onAction: "messageActionForeground",
  error: "error",
  errorSurface: "errorSurface",
  errorText: "errorForeground",
} as const satisfies Record<string, ThemeColorRole>;

export type OverlayTheme = Record<keyof typeof OVERLAY_ROLES, string>;

/**
 * Reads the painted theme. `read` returns a CSS variable value and `toHex` turns any CSS color
 * into `#rrggbb`. A color that cannot be read stays empty: the engine keeps its own for it.
 */
export function readOverlayTheme(
  read: (variable: string) => string,
  toHex: (color: string) => string,
): OverlayTheme {
  return Object.fromEntries(
    Object.entries(OVERLAY_ROLES).map(([key, role]) => {
      const color = read(getThemeColorVariable(role)).trim();
      return [key, color ? toHex(color) : ""];
    }),
  ) as OverlayTheme;
}

export function sameOverlayTheme(stored: unknown, next: OverlayTheme): boolean {
  if (typeof stored !== "object" || stored === null) return false;
  const values = stored as Record<string, unknown>;
  return Object.entries(next).every(([key, value]) => values[key] === value);
}
