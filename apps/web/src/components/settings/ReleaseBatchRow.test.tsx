import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";

import { ReleaseBatchRow } from "./ReleaseBatchRow";

const state = vi.hoisted(() => ({ sha: undefined as string | undefined }));
vi.mock("../../state/desktopUpdate", () => ({
  useDesktopUpdateState: () => ({ runningLocalSha: state.sha }),
}));

const render = (bridge: object | undefined) => {
  vi.stubGlobal("window", { desktopBridge: bridge });
  return renderToStaticMarkup(<ReleaseBatchRow />);
};

afterEach(() => vi.unstubAllGlobals());

it("renders nothing without a staged local build", () => {
  state.sha = undefined;
  expect(render({ releaseControl: vi.fn() })).toBe("");
});

it("renders nothing without the desktop bridge", () => {
  state.sha = "abc1234";
  expect(render(undefined)).toBe("");
});

it("renders the row with a staged local build and the bridge", () => {
  state.sha = "abc1234";
  const html = render({ releaseControl: vi.fn() });
  expect(html).toContain("Release batch");
  expect(html).toContain("Ship now");
});
