import { describe, expect, it, vi } from "vite-plus/test";

import "~/index.css";

import { render } from "../../../test/render";
import { ImageTile } from "./ImageTile";

const PICTURE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>')}`;
const picture = () => document.querySelector<HTMLImageElement>("figure img");

describe("ImageTile", () => {
  it("fades a picture in when its run ends on screen", async () => {
    await using screen = await render(<ImageTile src={null} state="running" status="Running" />);
    expect(picture()).toBeNull();
    await screen.rerender(<ImageTile src={PICTURE} state="bare" />);
    await vi.waitFor(() => expect(picture()!.getAnimations().length).toBeGreaterThan(0));
    await vi.waitFor(() => expect(getComputedStyle(picture()!).opacity).toBe("1"));
  });

  it("shows the alt text when the new picture cannot load", async () => {
    await using screen = await render(<ImageTile src={null} state="running" status="Running" />);
    await screen.rerender(<ImageTile src="data:image/png;base64,AA" alt="A helmet" state="bare" />);
    await vi.waitFor(() => expect(getComputedStyle(picture()!).opacity).toBe("1"));
  });

  it("shows a picture that was already done with no motion", async () => {
    await using _screen = await render(<ImageTile src={PICTURE} state="bare" />);
    expect(getComputedStyle(picture()!).opacity).toBe("1");
    expect(picture()!.getAnimations()).toHaveLength(0);
  });
});
