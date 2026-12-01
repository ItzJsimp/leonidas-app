import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { useRememberedHeight } from "./useRememberedHeight";

function Probe({ loading, contentHeight }: { loading: boolean; contentHeight: number }) {
  const { ref, minHeight } = useRememberedHeight("probe", loading);
  return (
    <div
      ref={ref}
      data-testid="box"
      style={{ width: 300, ...(minHeight === undefined ? {} : { minHeight }) }}
    >
      {loading ? null : <div style={{ height: contentHeight }} />}
    </div>
  );
}

const boxHeight = (screen: { container: HTMLElement }) =>
  (screen.container.querySelector("[data-testid=box]") as HTMLElement).offsetHeight;

it("gives the placeholder the height the content had on the last visit", async () => {
  localStorage.clear();
  {
    await using first = await render(<Probe loading={false} contentHeight={240} />, {
      router: false,
    });
    await expect.poll(() => localStorage.length).toBe(1);
    expect(boxHeight(first)).toBe(240);
  }
  await using second = await render(<Probe loading contentHeight={240} />, { router: false });
  expect(boxHeight(second)).toBe(240);
  await second.rerender(<Probe loading={false} contentHeight={120} />);
  // Loaded content sets its own height again: no stale minimum stays behind.
  expect(boxHeight(second)).toBe(120);
});

it("keeps the placeholder at its own size before the first measurement", async () => {
  localStorage.clear();
  await using screen = await render(<Probe loading contentHeight={240} />, { router: false });
  expect(boxHeight(screen)).toBe(0);
});
