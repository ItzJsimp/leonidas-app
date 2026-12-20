export const MAX_BROWSER_TABS_PER_THREAD = 8;

export type BrowserOpenBlock = "busy" | "not-allowed" | "limit";

/** Why a Surface > Browser click must not open another tab, or null when it may. */
export function browserOpenBlock(input: {
  readonly inFlight: boolean;
  readonly canOperatePreview: boolean;
  readonly openTabCount: number;
}): BrowserOpenBlock | null {
  if (input.inFlight) return "busy";
  if (!input.canOperatePreview) return "not-allowed";
  if (input.openTabCount >= MAX_BROWSER_TABS_PER_THREAD) return "limit";
  return null;
}

export const BROWSER_OPEN_BLOCK_TOAST: Record<
  Exclude<BrowserOpenBlock, "busy">,
  { readonly title: string; readonly description: string }
> = {
  "not-allowed": {
    title: "Could not open the browser",
    description: "You do not have permission to use the browser in this environment.",
  },
  limit: {
    title: `This chat has ${MAX_BROWSER_TABS_PER_THREAD} browser tabs`,
    description: "Close one to open another.",
  },
};
