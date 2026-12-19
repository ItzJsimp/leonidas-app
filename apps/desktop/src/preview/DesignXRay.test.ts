import { describe, expect, it, vi } from "vite-plus/test";

import { createDesignXRayController, scanDocumentForDesignDrift } from "./DesignXRay.ts";

// The desktop test project has no DOM. These stand-ins cover only the members the
// scanner and the overlay read, so each case states its colors and boxes directly.
interface ComputedStyle {
  color: string;
  backgroundColor: string;
  display: string;
  visibility: string;
  opacity: string;
  fontSize: string;
  fontWeight: string;
  columnGap: string;
  rowGap: string;
}

const DEFAULT_STYLE: ComputedStyle = {
  color: "rgb(0, 0, 0)",
  backgroundColor: "rgba(0, 0, 0, 0)",
  display: "block",
  visibility: "visible",
  opacity: "1",
  fontSize: "16px",
  fontWeight: "400",
  columnGap: "normal",
  rowGap: "normal",
};

class FakeElement {
  id = "";
  className = "";
  parentElement: FakeElement | null = null;
  readonly children: FakeElement[] = [];
  readonly childNodes: Array<{ nodeType: number; textContent: string }> = [];
  readonly attributes = new Map<string, string>();
  readonly style = { cssText: "" };
  isConnected = true;
  textContent = "";
  box = { left: 10, top: 10, width: 100, height: 20 };
  computed: ComputedStyle = { ...DEFAULT_STYLE };
  shadow: FakeElement | null = null;

  readonly tagName: string;

  constructor(tagName: string) {
    this.tagName = tagName;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  closest(selector: string): FakeElement | null {
    const names = selector.split(",").map((part) => part.replace(/^\[|\]$/g, ""));
    const find = (node: FakeElement | null): FakeElement | null =>
      node === null || names.some((name) => node.attributes.has(name))
        ? node
        : find(node.parentElement);
    return find(this);
  }
  getBoundingClientRect() {
    return { ...this.box, x: this.box.left, y: this.box.top };
  }
  querySelectorAll(_selector: string): FakeElement[] {
    return this.children.flatMap((child) => [child, ...child.querySelectorAll("*")]);
  }
  appendChild(child: FakeElement): void {
    child.parentElement = this;
    this.children.push(child);
  }
  append(...nodes: FakeElement[]): void {
    for (const node of nodes) this.appendChild(node);
  }
  replaceChildren(): void {
    this.children.length = 0;
  }
  attachShadow(): FakeElement {
    this.shadow = new FakeElement("#shadow");
    return this.shadow;
  }
  remove(): void {
    const siblings = this.parentElement?.children;
    siblings?.splice(siblings.indexOf(this), 1);
    this.parentElement = null;
    this.isConnected = false;
  }
}

interface ElementOptions {
  readonly text?: string;
  readonly id?: string;
  readonly className?: string;
  readonly attrs?: Record<string, string>;
  readonly style?: Partial<ComputedStyle>;
  readonly hidden?: boolean;
  readonly children?: ReadonlyArray<FakeElement>;
}

const el = (tag: string, options: ElementOptions = {}): FakeElement => {
  const element = new FakeElement(tag.toUpperCase());
  element.id = options.id ?? "";
  element.className = options.className ?? "";
  Object.assign(element.computed, options.style);
  for (const [name, value] of Object.entries(options.attrs ?? {}))
    element.setAttribute(name, value);
  if (options.text) element.childNodes.push({ nodeType: 3, textContent: options.text });
  if (options.hidden) element.box = { left: 0, top: 0, width: 0, height: 0 };
  for (const child of options.children ?? []) element.appendChild(child);
  return element;
};

const setup = (...bodyChildren: FakeElement[]) => {
  const documentElement = new FakeElement("HTML");
  const body = el("body", { children: bodyChildren });
  documentElement.appendChild(body);
  const doc = {
    body,
    documentElement,
    createElement: (tag: string) => new FakeElement(tag.toUpperCase()),
  };
  const win = {
    innerWidth: 390,
    innerHeight: 844,
    location: { href: "http://localhost:3000/" },
    getComputedStyle: (element: FakeElement) => element.computed,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    requestAnimationFrame: vi.fn(() => 1),
    cancelAnimationFrame: vi.fn(),
  };
  return { doc, win, documentElement };
};

const scan = (...bodyChildren: FakeElement[]) => {
  const { doc, win } = setup(...bodyChildren);
  return scanDocumentForDesignDrift(doc as unknown as Document, win as unknown as Window);
};

const lowText = (options: ElementOptions = {}) =>
  el("p", { text: "low", style: { color: "rgb(170, 170, 170)" }, ...options });

describe("scanDocumentForDesignDrift contrast", () => {
  it("flags text below 4.5:1 and reports the measured ratio", () => {
    const report = scan(lowText({ id: "note" }));
    expect(report.url).toBe("http://localhost:3000/");
    expect(report.viewportWidth).toBe(390);
    expect(report.viewportHeight).toBe(844);
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({
      kind: "contrast",
      selector: "p#note",
      measured: "2.3:1",
      expected: "4.5:1",
      label: "2.3:1 contrast",
      rect: { x: 10, y: 10, width: 100, height: 20 },
    });
  });

  it("passes text at or above 4.5:1", () => {
    expect(scan(el("p", { text: "ok" })).findings).toEqual([]);
  });

  it("uses the 3:1 limit for large text", () => {
    const gray = { color: "rgb(136, 136, 136)" };
    const report = scan(
      el("p", { text: "Large", style: { ...gray, fontSize: "24px" } }),
      el("p", { text: "Small", style: { ...gray, fontSize: "14px" } }),
    );
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({ measured: "3.5:1", expected: "4.5:1" });
  });

  it("uses the 3:1 limit for bold text of 18.67px or more", () => {
    const report = scan(
      el("p", {
        text: "Bold",
        style: { color: "rgb(136, 136, 136)", fontSize: "19px", fontWeight: "700" },
      }),
    );
    expect(report.findings).toEqual([]);
  });

  it("measures against the nearest opaque ancestor background", () => {
    const report = scan(
      el("div", {
        className: "dark",
        style: { backgroundColor: "rgb(17, 17, 17)" },
        children: [
          el("p", { text: "Light on dark", style: { color: "rgb(255, 255, 255)" } }),
          el("p", { text: "Dark on dark", className: "d3", style: { color: "rgb(51, 51, 51)" } }),
        ],
      }),
    );
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]?.selector).toBe("div.dark > p.d3");
  });

  it("blends a translucent background over the one behind it", () => {
    const report = scan(
      el("div", {
        style: { backgroundColor: "rgb(0, 0, 0)" },
        children: [
          el("div", {
            style: { backgroundColor: "rgba(255, 255, 255, 0.5)" },
            children: [el("p", { text: "mid", style: { color: "rgb(128, 128, 128)" } })],
          }),
        ],
      }),
    );
    expect(report.findings.map((finding) => finding.kind)).toEqual(["contrast"]);
  });

  it("reads Chromium's color(srgb ...) form", () => {
    const report = scan(
      el("p", { text: "low", style: { color: "color(srgb 0.667 0.667 0.667)" } }),
    );
    expect(report.findings[0]?.measured).toBe("2.3:1");
  });
});

describe("scanDocumentForDesignDrift hex", () => {
  it("flags typed hex, rgb and hsl colors but not tokens", () => {
    const span = (style: string) => el("span", { attrs: { style } });
    const hex = scan(
      span("color:#3b82f6"),
      span("background-color:rgb(1, 2, 3);color:#000"),
      span("border-color:hsl(10 20% 30%);color:#000"),
      span("color:var(--color-foreground)"),
      span("width:10px;color:#000"),
      span("background:var(--x, #fff)"),
    ).findings.filter((finding) => finding.kind === "hex");
    expect(hex.map((finding) => finding.measured)).toEqual([
      "#3b82f6",
      "rgb(1, 2, 3)",
      "hsl(10 20% 30%)",
      "#000",
    ]);
    expect(hex[0]).toMatchObject({ expected: "a design token", label: "#3b82f6" });
  });
});

describe("scanDocumentForDesignDrift grid", () => {
  const box = (gap: string, display = "flex", id = "") =>
    el("div", { id, style: { display, columnGap: gap, rowGap: gap } });

  it("flags a flex or grid gap that is not a multiple of 4px", () => {
    const report = scan(
      box("6px", "flex", "a"),
      box("8px"),
      box("12px", "grid"),
      box("6px", "block"),
    );
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({
      kind: "grid",
      selector: "div#a",
      measured: "6px",
      expected: "8px",
      label: "gap 6px · grid 8px",
    });
  });

  it("ignores a flex container with no gap", () => {
    expect(scan(box("normal"), box("0px")).findings).toEqual([]);
  });
});

describe("scanDocumentForDesignDrift limits", () => {
  it("skips hidden elements and the annotation and X-Ray overlays", () => {
    const report = scan(
      lowText({ hidden: true }),
      el("div", { attrs: { "data-t3code-annotation-ui": "" }, children: [lowText()] }),
      el("div", { attrs: { "data-t3code-xray-ui": "" }, children: [lowText()] }),
      lowText({ style: { color: "rgb(170, 170, 170)", display: "none" } }),
      lowText({ style: { color: "rgb(170, 170, 170)", visibility: "hidden" } }),
      lowText({ style: { color: "rgb(170, 170, 170)", opacity: "0" } }),
    );
    expect(report.findings).toEqual([]);
  });

  it("stops at 30 findings", () => {
    const report = scan(...Array.from({ length: 60 }, () => lowText()));
    expect(report.findings).toHaveLength(30);
    expect(new Set(report.findings.map((finding) => finding.id)).size).toBe(30);
  });

  it("looks at no more than 200 visible elements", () => {
    const filler = Array.from({ length: 200 }, () => el("i"));
    expect(scan(...filler, lowText()).findings).toEqual([]);
    expect(scan(...filler.slice(0, 199), lowText()).findings).toHaveLength(1);
  });
});

describe("createDesignXRayController", () => {
  const overlays = (documentElement: FakeElement) =>
    documentElement.children.filter((child) => child.attributes.has("data-t3code-xray-ui"));

  it("paints an isolated overlay, rescans without a second one, and removes it on disable", () => {
    const { doc, win, documentElement } = setup(lowText());
    const controller = createDesignXRayController(
      doc as unknown as Document,
      win as unknown as Window,
    );

    const report = controller.enable();
    expect(report.findings).toHaveLength(1);
    expect(overlays(documentElement)).toHaveLength(1);
    // One outline and one pill, drawn inside the closed shadow root.
    expect(overlays(documentElement)[0]?.shadow?.children[0]?.children).toHaveLength(2);
    expect(win.addEventListener).toHaveBeenCalledWith("scroll", expect.any(Function), {
      capture: true,
      passive: true,
    });

    // The overlay is not part of the page, so a rescan finds the same one finding.
    expect(controller.enable().findings).toHaveLength(1);
    expect(overlays(documentElement)).toHaveLength(1);

    controller.disable();
    expect(overlays(documentElement)).toHaveLength(0);
    expect(win.removeEventListener).toHaveBeenCalledWith("scroll", expect.any(Function), true);
    expect(win.removeEventListener).toHaveBeenCalledWith("resize", expect.any(Function));
    controller.disable();
  });

  it("repaints on the next frame after a scroll and cancels the frame on disable", () => {
    const { doc, win } = setup(lowText());
    const controller = createDesignXRayController(
      doc as unknown as Document,
      win as unknown as Window,
    );
    controller.enable();
    const onScroll = win.addEventListener.mock.calls.find(
      ([type]) => type === "scroll",
    )![1] as () => void;
    onScroll();
    onScroll();
    expect(win.requestAnimationFrame).toHaveBeenCalledTimes(1);
    controller.disable();
    expect(win.cancelAnimationFrame).toHaveBeenCalledWith(1);
  });
});
