import { cloneElement, type ReactElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { ComposerBannerStack, visibleNoticeCount } from "./ComposerBannerStack";

vi.mock("../ui/popover", () => ({
  Popover: "popover",
  PopoverTrigger: ({ render, children }: { render: ReactElement; children: ReactNode }) =>
    cloneElement(render, {}, children),
  PopoverPopup: "popup",
}));
vi.mock("../ui/button", () => ({ Button: "button" }));
vi.mock("../ui/scroll-area", () => ({ ScrollArea: "div" }));

let renderer: ReactTestRenderer;
afterEach(async () => {
  if (renderer) await act(() => renderer.unmount());
  vi.unstubAllGlobals();
});

it("only offers notice details when the description cannot fit", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  let resize = () => {};
  let mutate = () => {};
  vi.stubGlobal(
    "MutationObserver",
    class {
      constructor(callback: () => void) {
        mutate = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly callback: (entries: { target: unknown }[]) => void) {}
      observe(target: unknown) {
        resize = () => this.callback([{ target }]);
      }
      disconnect() {}
    },
  );
  let position = "static";
  vi.stubGlobal("getComputedStyle", () => ({ position }));
  let availableWidth = 200;
  const nested = { clientWidth: 100, scrollWidth: 80 };
  const text = {
    querySelectorAll: () => [nested],
    get clientWidth() {
      return (
        availableWidth -
        (renderer?.root.findAllByProps({ "aria-label": "Show notice details" }).length ? 28 : 0)
      );
    },
    scrollWidth: 80,
  };
  await act(() => {
    renderer = create(
      <ComposerBannerStack
        items={[
          {
            id: "usage",
            variant: "info",
            icon: null,
            title: "Usage limits",
            description: "OpenCode",
          },
        ]}
      />,
      {
        createNodeMock: (element) =>
          element.type === "span" ? text : element.type === "button" ? { offsetWidth: 24 } : null,
      },
    );
  });
  const details = () => renderer.root.findAllByProps({ "aria-label": "Show notice details" });
  expect(details()).toHaveLength(0);
  text.scrollWidth = 300;
  await act(() => resize());
  expect(details()).toHaveLength(1);
  // It fits without the icon: the icon must not keep its own overflow alive.
  availableWidth = 308;
  await act(() => resize());
  expect(details()).toHaveLength(0);
  text.scrollWidth = 80;
  await act(() => resize());
  expect(details()).toHaveLength(0);
  nested.scrollWidth = 500;
  await act(() => mutate());
  expect(details()).toHaveLength(1);
  nested.scrollWidth = 80;
  await act(() => mutate());
  expect(details()).toHaveLength(0);
  position = "absolute";
  await act(() => resize());
  expect(details()).toHaveLength(1);
  position = "static";
  await act(() => resize());
  expect(details()).toHaveLength(0);
});

it("shows up to three rows, then folds the rest into one More row", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "MutationObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("getComputedStyle", () => ({ position: "static" }));
  const titles = () =>
    renderer.root
      .findAll((node) => node.type === "span" && typeof node.props.children === "string")
      .map((node) => node.props.children as string);
  const notice = (id: string, title: string) => ({
    id,
    variant: "info" as const,
    icon: null,
    title,
  });
  await act(() => {
    renderer = create(
      <ComposerBannerStack
        items={[
          notice("turns", "46 turns"),
          { id: "work", variant: "default", priority: "activity", content: "Getting started" },
          notice("cache", "Cache expired"),
          notice("branch", "Branch changed"),
          notice("server", "Server update"),
        ]}
      />,
      { createNodeMock: () => ({ offsetWidth: 0, clientWidth: 100, scrollWidth: 50 }) },
    );
  });
  const text = () => titles().join("|");
  // One activity row leaves room for two notices. The other two fold.
  expect(text()).toContain("46 turns");
  expect(text()).toContain("Cache expired");
  expect(text()).not.toContain("Branch changed");
  expect(text()).toContain("2 more");
  await act(() => renderer.root.findByProps({ "aria-label": "Show more notices" }).props.onClick());
  expect(text()).toContain("Branch changed");
  expect(text()).toContain("Server update");
  expect(text()).toContain("Show fewer");
  await act(() =>
    renderer.root.findByProps({ "aria-label": "Show fewer notices" }).props.onClick(),
  );
  expect(text()).not.toContain("Server update");
});

it("counts visible notices from the room that activity rows leave", () => {
  expect(visibleNoticeCount(2, 1, false)).toBe(2);
  expect(visibleNoticeCount(4, 1, false)).toBe(2);
  expect(visibleNoticeCount(4, 0, false)).toBe(3);
  expect(visibleNoticeCount(4, 3, false)).toBe(1);
  expect(visibleNoticeCount(4, 1, true)).toBe(4);
  expect(visibleNoticeCount(0, 0, false)).toBe(0);
});
