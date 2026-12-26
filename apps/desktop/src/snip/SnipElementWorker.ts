// Finds the controls under the pointer with UI Automation. It runs in a forked Node-mode child,
// because a slow app can block an accessibility call for seconds.
// @effect-diagnostics globalTimers:off -- This plain child process has no Effect runtime.
import type { Element } from "@crowecawcaw/xa11y";

import type { SnipElementRequest, SnipElementResult } from "./SnipElements.ts";
import { contains, type SnipRect } from "./SnipGeometry.ts";

process.once("disconnect", () => process.exit(0));

const MAX_DEPTH = 60;
/** Browsers and Electron apps build their tree only after the first question, in about a second. */
const RETRY_MS = 200;
const RETRIES_PER_WINDOW = 10;
/** An accessibility frame includes the invisible resize border: 8 pixels, or 40 at 500% scale. */
const FRAME_TOLERANCE_PX = 40;

type Node = { readonly rect: SnipRect; readonly children: () => Promise<ReadonlyArray<Node>> };

/** xa11y divides every coordinate by the scale of the display. */
const toPixels = (rect: SnipRect, scale: number): SnipRect => ({
  x: Math.round(rect.x * scale),
  y: Math.round(rect.y * scale),
  width: Math.round(rect.width * scale),
  height: Math.round(rect.height * scale),
});

const toNode = (element: Element, rect: SnipRect, scale: number): Node => {
  let loaded: Promise<ReadonlyArray<Node>> | undefined;
  return {
    rect,
    children: () => {
      loaded ??= element.children().then(
        (children) =>
          children.flatMap((child) => {
            const bounds = child.bounds;
            return bounds && bounds.width > 0 && bounds.height > 0 && child.visible
              ? [toNode(child, toPixels(bounds, scale), scale)]
              : [];
          }),
        () => [],
      );
      // An app that still builds its tree answers with nothing. Ask it again next time.
      return loaded.then((nodes) => {
        if (nodes.length === 0) loaded = undefined;
        return nodes;
      });
    },
  };
};

const sameFrame = (a: SnipRect, b: SnipRect) =>
  Math.abs(a.x - b.x) <= FRAME_TOLERANCE_PX &&
  Math.abs(a.y - b.y) <= FRAME_TOLERANCE_PX &&
  Math.abs(a.x + a.width - b.x - b.width) <= FRAME_TOLERANCE_PX &&
  Math.abs(a.y + a.height - b.y - b.height) <= FRAME_TOLERANCE_PX;

async function main() {
  const { App } = await import("@crowecawcaw/xa11y");
  const apps = App.list().catch(() => []);
  const roots = new Map<number, Promise<Node | undefined>>();
  const retries = new Map<number, number>();
  let latest: SnipElementRequest | undefined;
  let busy = false;
  let wake = () => {};

  const findRoot = async ({ window, scale }: SnipElementRequest): Promise<Node | undefined> => {
    const isWindow = (app: Pick<InstanceType<typeof App>, "asElement">) => {
      const { bounds } = app.asElement();
      return bounds !== null && sameFrame(toPixels(bounds, scale), window.bounds);
    };
    const match = (await apps).find((app) => app.name === window.title && isWindow(app));
    // The taskbar has no title and is not in the list.
    const app =
      match ??
      (window.processId === undefined
        ? undefined
        : await App.byPid(window.processId, { timeout: 0 }).catch(() => undefined));
    return app && isWindow(app) ? toNode(app.asElement(), window.bounds, scale) : undefined;
  };

  const lookUp = async (request: SnipElementRequest) => {
    const { window, point } = request;
    let root = roots.get(window.id);
    if (!root) roots.set(window.id, (root = findRoot(request)));
    const start = await root;
    const rects: SnipRect[] = [];
    let level: ReadonlyArray<Node> = start ? [start] : [];
    for (let depth = 0; depth < MAX_DEPTH && level.length > 0; depth += 1) {
      const children = (await Promise.all(level.map((node) => node.children()))).flat();
      for (const child of children) rects.push(child.rect);
      // The pointer moved on. Send what this walk found and start the next one.
      if (latest !== request) break;
      level = children.filter((child) => contains(child.rect, point));
    }
    process.send?.({ windowId: window.id, rects } satisfies SnipElementResult);
  };

  const drain = async () => {
    if (busy) return;
    busy = true;
    let request = latest;
    while (request) {
      const current = request;
      await lookUp(current).catch(() => undefined);
      const tried = retries.get(current.window.id) ?? 0;
      const retry = latest === current && tried < RETRIES_PER_WINDOW;
      if (retry) {
        retries.set(current.window.id, tried + 1);
        // A new question ends the pause at once.
        await new Promise<void>((resolve) => {
          wake = resolve;
          setTimeout(resolve, RETRY_MS);
        });
      }
      request = retry || latest !== current ? latest : undefined;
    }
    busy = false;
  };
  process.on("message", (request: SnipElementRequest) => {
    latest = request;
    wake();
    void drain();
  });
  process.send?.("ready");
}

void main().catch(() => process.exit(1));
