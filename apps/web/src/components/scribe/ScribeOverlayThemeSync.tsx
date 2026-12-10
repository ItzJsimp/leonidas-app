import { useEffect, useState } from "react";

import { useEnvironmentQuery } from "~/state/query";
import { usePrimaryEnvironment } from "~/state/environments";
import { scribePatchSettings, scribeSettingsQuery } from "~/state/scribe";
import { useAtomCommand } from "~/state/use-atom-command";

import { type OverlayTheme, readOverlayTheme, sameOverlayTheme } from "./overlayTheme.logic";

/** Any CSS color as `#rrggbb`. A canvas understands every format a theme can use. */
function canvasHex(context: CanvasRenderingContext2D, color: string): string {
  context.clearRect(0, 0, 1, 1);
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

function paintedTheme(): OverlayTheme | null {
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  const style = getComputedStyle(document.documentElement);
  const theme = readOverlayTheme(
    (variable) => style.getPropertyValue(variable),
    (color) => canvasHex(context, color),
  );
  return theme.surface && theme.text ? theme : null;
}

/** The app theme on screen, read again after each theme change. */
function usePaintedTheme(): OverlayTheme | null {
  const [theme, setTheme] = useState<OverlayTheme | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    // A theme preview changes many variables at once: wait until it settles.
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setTheme(paintedTheme()), 500);
    };
    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "class", "data-theme-id"],
    });
    schedule();
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);
  return theme;
}

/**
 * Sends the app theme to the Scribe engine, so the dictation pill and the rewrite picker match
 * the app. Mounted in the desktop app only: a phone must not repaint the overlays on a PC.
 */
export function ScribeOverlayThemeSync() {
  const environmentId = usePrimaryEnvironment()?.environmentId ?? null;
  const settings = useEnvironmentQuery(
    environmentId ? scribeSettingsQuery({ environmentId, input: {} }) : null,
  ).data;
  const patch = useAtomCommand(scribePatchSettings, { reportFailure: false });
  const theme = usePaintedTheme();
  const hud = settings?.sections.hud;

  useEffect(() => {
    // An older engine has no `theme` key and refuses it.
    if (!environmentId || !theme || !hud || hud.theme === undefined) return;
    if (sameOverlayTheme(hud.theme, theme)) return;
    void patch({ environmentId, input: { section: "hud", values: { theme } } });
  }, [environmentId, theme, hud, patch]);

  return null;
}
