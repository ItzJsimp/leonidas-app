import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { useAtomQueryRunner } from "./use-atom-query-runner";

it("keeps one runner across renders, so effects that depend on it run once", async () => {
  const seen = new Set<unknown>();
  function Probe({ value }: { value: number }) {
    seen.add(useAtomQueryRunner(() => undefined as never));
    return <>{value}</>;
  }
  await using screen = await render(<Probe value={1} />);
  await screen.rerender(<Probe value={2} />);

  expect(seen.size).toBe(1);
});
