// iPhone "Text Size" (Dynamic Type) for the Home Screen app. WebKit exposes it only through the
// `-apple-system-body` font, so we read that font's size and scale the root size to match.
// Every rem-based size in the app then follows the setting. Large (17px) is the default size.
const SYSTEM_DEFAULT_PX = 17;
const BASE_ROOT_PX = 16;
// Past 1.3x the fixed-size pieces (tab bar, header) stop fitting; the accessibility sizes stay capped.
const MIN_SCALE = 0.88;
const MAX_SCALE = 1.3;

export function dynamicTypeScale(systemBodyPx: number): number {
  if (!Number.isFinite(systemBodyPx) || systemBodyPx <= 0) return 1;
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, systemBodyPx / SYSTEM_DEFAULT_PX));
}

function readSystemBodyPx(): number {
  const probe = document.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;font:-apple-system-body;";
  document.body.append(probe);
  const px = Number.parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  return px;
}

/** Follow the iPhone text size now and whenever the app comes back to the front. */
export function installDynamicType(): void {
  if (!window.matchMedia("(pointer: coarse)").matches) return;
  if (!CSS.supports("font", "-apple-system-body")) return;
  const apply = () => {
    const scale = dynamicTypeScale(readSystemBodyPx());
    document.documentElement.style.fontSize = scale === 1 ? "" : `${BASE_ROOT_PX * scale}px`;
  };
  apply();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") apply();
  });
}
