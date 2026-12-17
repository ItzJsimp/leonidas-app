import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { rowsAfter, toggleGroupWithMotion } from "./collapseMotion";

interface FakeRow {
  readonly id: string;
  readonly isRow: boolean;
  readonly offsetHeight: number;
  nextElementSibling: FakeRow | null;
  readonly animate: ReturnType<typeof vi.fn>;
  readonly cancel: ReturnType<typeof vi.fn>;
  finish: () => void;
}

function chain(specs: ReadonlyArray<[string, boolean]>): FakeRow[] {
  const rows = specs.map(([id, isRow]) => {
    const cancel = vi.fn();
    const row: FakeRow = {
      id,
      isRow,
      offsetHeight: 36,
      nextElementSibling: null,
      cancel,
      finish: () => {},
      animate: vi.fn(() => {
        const finished = new Promise<void>((resolve) => {
          row.finish = resolve;
        });
        return { finished, cancel };
      }),
    };
    return row;
  });
  rows.forEach((row, index) => (row.nextElementSibling = rows[index + 1] ?? null));
  return rows;
}

const asElements = (rows: FakeRow[]) => rows as unknown as HTMLElement[];

function stubMotion(reduced: boolean) {
  vi.stubGlobal("window", { matchMedia: () => ({ matches: reduced }) });
  vi.stubGlobal("document", { documentElement: { dataset: {} } });
  vi.stubGlobal("Element", { prototype: { animate: () => {} } });
  vi.stubGlobal("getComputedStyle", () => ({
    paddingTop: "2px",
    paddingBottom: "2px",
    marginTop: "0px",
    marginBottom: "0px",
  }));
}

afterEach(() => vi.unstubAllGlobals());

describe("rowsAfter", () => {
  it("takes the rows after the heading and stops at the first non-row", () => {
    const [heading, a, b, , d] = chain([
      ["heading", false],
      ["a", true],
      ["b", true],
      ["next-heading", false],
      ["d", true],
    ]);
    const found = rowsAfter(
      heading as unknown as Element,
      (row) => (row as unknown as FakeRow).isRow,
    );
    expect(found).toEqual([a, b]);
    expect(found).not.toContain(d);
  });

  it("returns nothing without a heading", () => {
    expect(rowsAfter(null, () => true)).toEqual([]);
  });
});

describe("toggleGroupWithMotion", () => {
  it("commits at once when motion is off", () => {
    const commit = vi.fn();
    toggleGroupWithMotion({ key: "off", expanding: false, rows: () => [], commit });
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("shrinks only the leaving rows, then commits once and cancels the fill", async () => {
    stubMotion(false);
    const [, a, b] = chain([
      ["heading", false],
      ["a", true],
      ["open", true],
    ]);
    const commit = vi.fn();
    const options = {
      key: "group",
      expanding: false,
      rows: () => asElements([a!, b!]),
      stays: (row: HTMLElement) => (row as unknown as FakeRow).id === "open",
      commit,
    };
    toggleGroupWithMotion(options);
    expect(a!.animate).toHaveBeenCalledTimes(1);
    expect(b!.animate).not.toHaveBeenCalled();
    const [frames] = a!.animate.mock.calls[0]!;
    expect(frames[0]).toMatchObject({ height: "36px", paddingTop: "2px", opacity: 1 });
    expect(frames[1]).toMatchObject({ height: "0px", paddingTop: "0px", opacity: 0 });
    expect(commit).not.toHaveBeenCalled();

    // A second click while it closes is ignored.
    toggleGroupWithMotion(options);
    expect(a!.animate).toHaveBeenCalledTimes(1);

    a!.finish();
    await vi.waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
    expect(a!.cancel).toHaveBeenCalledTimes(1);
  });

  it("still commits when the animation clock is paused", async () => {
    stubMotion(false);
    vi.useFakeTimers();
    const [, a] = chain([
      ["heading", false],
      ["a", true],
    ]);
    const commit = vi.fn();
    toggleGroupWithMotion({
      key: "paused",
      expanding: false,
      rows: () => asElements([a!]),
      commit,
    });
    // `a.finish` is never called, as in a hidden window.
    await vi.advanceTimersByTimeAsync(300);
    expect(commit).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("fades only under reduced motion", () => {
    stubMotion(true);
    const [, a] = chain([
      ["heading", false],
      ["a", true],
    ]);
    toggleGroupWithMotion({
      key: "fade",
      expanding: false,
      rows: () => asElements([a!]),
      commit: vi.fn(),
    });
    const [frames] = a!.animate.mock.calls[0]!;
    expect(frames).toEqual([{ opacity: 1 }, { opacity: 0 }]);
  });

  it("grows only the rows that the commit added", () => {
    stubMotion(false);
    const [, a, b] = chain([
      ["heading", false],
      ["kept", true],
      ["new", true],
    ]);
    let shown = [a!];
    const commit = vi.fn(() => (shown = [a!, b!]));
    toggleGroupWithMotion({ key: "grow", expanding: true, rows: () => asElements(shown), commit });
    expect(commit).toHaveBeenCalledTimes(1);
    expect(a!.animate).not.toHaveBeenCalled();
    expect(b!.animate).toHaveBeenCalledTimes(1);
    expect(b!.animate.mock.calls[0]![1]).toMatchObject({ direction: "reverse", duration: 180 });
  });
});
