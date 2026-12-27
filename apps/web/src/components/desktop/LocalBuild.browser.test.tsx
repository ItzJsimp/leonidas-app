import type { DesktopUpdateState } from "@t3tools/contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import "../../index.css";
import { render } from "../../../test/render";
import { UpdateReadyPill } from "../sidebar/UpdateReadyPill";
import { SidebarProvider } from "../ui/sidebar";
import { useLocalRestartStore } from "./LocalBuildCoordinator";
import { useRestartHoldStore } from "./restartHold";
import { UpdateDetailsDialogHost } from "./UpdateDetailsDialog";

const change = {
  id: "sidebar",
  sha: "s1",
  threadId: "t1",
  notes: ["Added a filter for chats that wait on you."],
  status: "approved" as const,
  error: "",
  approvedAt: new Date().toISOString(),
  live: false,
};
const state = {
  enabled: true,
  status: "idle",
  channel: "latest",
  currentVersion: "0.2.0",
  hostArch: "x64",
  appArch: "x64",
  runningUnderArm64Translation: false,
  availableVersion: null,
  downloadedVersion: null,
  releaseNotes: [],
  omittedReleaseCount: 0,
  downloadPercent: null,
  checkedAt: null,
  message: null,
  errorContext: null,
  canRetry: false,
  localUpdateSha: "abc1234",
  localBuild: {
    state: "ready",
    message: "",
    applies: "restart",
    notes: [
      { id: "old", note: "Fixed a crash when you close a chat.", isNew: false },
      { id: "sidebar:s1", note: change.notes[0]!, isNew: true },
    ],
    changes: [
      change,
      {
        ...change,
        id: "red",
        sha: "s2",
        notes: ["Improved the speed of the file list."],
        status: "not_landed",
        error: "red: tsc|apps/web",
        live: true,
      },
    ],
  },
} satisfies DesktopUpdateState;

vi.mock(import("../../state/desktopUpdate"), async (original) => ({
  ...(await original()),
  useDesktopUpdateState: () => state,
}));
vi.mock(import("@tanstack/react-router"), async (original) => ({
  ...(await original()),
  useNavigate: () => (() => Promise.resolve()) as never,
}));
vi.mock(import("./releaseHistory"), async (original) => ({
  ...(await original()),
  fetchReleaseHistory: async () => ({ entries: [], hasMore: false }),
}));

const removeLocalChange = vi.fn(() => Promise.resolve());

describe("local build in the update button and window", () => {
  it("shows what is new, what did not land, and removes a change", async () => {
    window.desktopBridge = {
      removeLocalChange,
      getLocalEnvironmentBootstraps: () => [],
    } as never;
    await page.viewport(1100, 800);
    await using _screen = await render(
      <SidebarProvider>
        <ul className="fixed bottom-4 left-4">
          <UpdateReadyPill />
        </ul>
        <UpdateDetailsDialogHost />
      </SidebarProvider>,
    );
    await page.getByRole("button", { name: /Local build ready/ }).click();
    await expect.element(page.getByText(/a filter for chats/)).toBeVisible();
    await expect.element(page.getByText(/Not landed: Improved the speed/)).toBeVisible();
    await page.screenshot({ path: "../../../.vitest/local-build-popover.png" });

    await page.getByRole("button", { name: "All details" }).click();
    const section = page.getByRole("region", { name: "Local build" });
    await expect.element(section.getByText(/Lands on main at/)).toBeVisible();
    await expect.element(section.getByText(/red: tsc\|apps\/web/)).toBeVisible();
    // One row for an approved change, not a second line under the notes.
    expect(section.getByText(change.notes[0]!).elements()).toHaveLength(1);
    await page.screenshot({ path: "../../../.vitest/local-build-window.png" });
    await section.getByRole("button", { name: "Remove" }).first().click();
    expect(removeLocalChange).toHaveBeenCalledWith("sidebar");
  });

  it("names the commands that hold the restart", async () => {
    useRestartHoldStore.setState({
      commands: [{ threadId: "t1" as never, title: "Fix the tests", label: "Run tests" }],
    });
    await using _screen = await render(
      <SidebarProvider>
        <ul className="fixed bottom-4 left-4">
          <UpdateReadyPill />
        </ul>
      </SidebarProvider>,
    );
    await page.getByRole("button", { name: /Update waits/ }).click();
    await expect.element(page.getByText("Run tests")).toBeVisible();
    await expect.element(page.getByText(/Restarts when this command is done/)).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Restart now" })).toBeVisible();
    // The popover fades in, so let it settle for the picture.
    await expect
      .poll(
        () =>
          getComputedStyle(
            document.querySelector('[aria-label="What changed in this local build"]')!,
          ).opacity,
      )
      .toBe("1");
    await page.screenshot({ path: "../../../.vitest/local-build-held.png" });
    useRestartHoldStore.setState({ commands: [], sinceMs: null });
  });

  it("says which restart it waits for", async () => {
    useLocalRestartStore.setState({
      phase: "pausing",
      waiting: [{ threadId: "t2" as never, title: "Long test" }],
    });
    await using _screen = await render(
      <SidebarProvider>
        <UpdateReadyPill />
      </SidebarProvider>,
    );
    await page.getByRole("button", { name: /Restarting soon/ }).click();
    await expect.element(page.getByText("Waiting for 1 chat to reach a safe point.")).toBeVisible();
    useLocalRestartStore.setState({ phase: "idle", waiting: [] });
  });
});
