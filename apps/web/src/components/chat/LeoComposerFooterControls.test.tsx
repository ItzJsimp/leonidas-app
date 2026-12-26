import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";

import { ComposerFooterPrimaryActions } from "./LeoComposerFooterControls";

vi.mock("./ContextWindowMeter", () => ({ ContextWindowMeter: () => <i data-ring="" /> }));
vi.mock("./ComposerPrimaryActions", () => ({ ComposerPrimaryActions: () => <i data-send="" /> }));

type Props = ComponentProps<typeof ComposerFooterPrimaryActions>;
const render = (props: Partial<Props>) =>
  renderToStaticMarkup(
    <ComposerFooterPrimaryActions {...({ onHandoff: () => {}, ...props } as Props)} />,
  );
const usage = {} as Props["activeContextWindow"];

describe("ComposerFooterPrimaryActions", () => {
  it("shows the ring, the model and Send in that order, with Handoff only in the ring's menu", () => {
    const html = render({ activeContextWindow: usage, modelControls: <i data-model="" /> });
    expect(html.match(/data-(ring|model|send)/g)).toEqual(["data-ring", "data-model", "data-send"]);
    expect(html).not.toContain("Handoff");
  });

  it("leaves out an empty ring beside the model", () => {
    expect(render({ activeContextWindow: null, modelControls: <i data-model="" /> })).not.toContain(
      "data-ring",
    );
  });

  it("keeps the ring and the Handoff button without model controls", () => {
    expect(render({ activeContextWindow: null })).toContain("data-ring");
    expect(render({ activeContextWindow: usage })).toContain("Handoff");
  });
});
