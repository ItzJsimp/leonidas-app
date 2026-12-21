import { createPortal } from "react-dom";
import { expect, it } from "vite-plus/test";

import { render } from "../../../test/render";
import { useVoiceHost, VoiceSlot } from "./VoiceSlot";

function Composer({ count }: { count: number }) {
  const host = useVoiceHost();
  return (
    <div data-count={count}>
      <VoiceSlot host={host} />
      {createPortal(<button type="button">mic</button>, host)}
    </div>
  );
}

it("keeps focus on the mic when the composer renders again", async () => {
  await using screen = await render(<Composer count={0} />, { router: false });
  const mic = screen.container.querySelector("button")!;
  mic.focus();

  await screen.rerender(<Composer count={1} />);
  await screen.rerender(<Composer count={2} />);

  expect(document.activeElement).toBe(mic);
});
