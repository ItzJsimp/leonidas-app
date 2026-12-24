import { describe, expect, it } from "vite-plus/test";

import "~/index.css";

import { render } from "../../../test/render";
import { EmptyMedia } from "./empty";

const moving = () =>
  document
    .querySelector("[data-slot=empty-media]")!
    .getAnimations({ subtree: true })
    .map((animation) => (animation as CSSTransition).transitionProperty);

describe("EmptyMedia", () => {
  it("opens the two back cards when it opts in", async () => {
    await using _screen = await render(<EmptyMedia variant="icon" fan />);
    expect(moving().filter((property) => property === "rotate")).toHaveLength(2);
  });

  it("stays still by default, so search results never move", async () => {
    await using _screen = await render(<EmptyMedia variant="icon" />);
    expect(moving()).toHaveLength(0);
  });
});
