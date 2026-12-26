import "~/index.css";

import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { BackgroundCommandRows } from "./BackgroundCommandRows";

const calls = vi.hoisted(() => ({ read: vi.fn(), stop: vi.fn() }));
vi.mock("../../state/orchestration", () => ({
  orchestrationEnvironment: {
    readBackgroundCommandOutput: "read",
    stopBackgroundCommand: "stop",
  },
}));
vi.mock("../../state/use-atom-command", () => ({
  useAtomCommand: (command: "read" | "stop") => calls[command],
}));
vi.mock("../../state/desktopUpdate", () => ({
  useDesktopUpdateState: () => null,
  useUpdatePreferencesStore: () => false,
}));

const COMMAND = `cd "D:/work" && python -u scripts/triage-memory-queue.py 2>&1 | cut -c1-160`;
const task = {
  taskId: "bg-1",
  kind: "command" as const,
  description: COMMAND,
  command: COMMAND,
  startedAt: DateTime.makeUnsafe(Date.now() - 701_000),
};
const rows = (tasks: Parameters<typeof BackgroundCommandRows>[0]["tasks"]) => (
  <div style={{ width: 640 }}>
    <BackgroundCommandRows
      tasks={tasks}
      environmentId={EnvironmentId.make("local")}
      threadId={ThreadId.make("thread-1")}
    />
  </div>
);

const readsOutput = () =>
  calls.read.mockResolvedValue({ _tag: "Success", value: { text: "judged 40 of 200\n" } });

describe("BackgroundCommandRows", () => {
  it("says what the command does, and shows the command and output only on request", async () => {
    readsOutput();
    await using screen = await render(rows([task]));
    const row = page.getByRole("button", { name: /triage memory queue/ }).first();
    await expect.element(row).toHaveAttribute("aria-expanded", "false");
    await expect.element(page.getByText("40 of 200")).toBeVisible();
    expect(page.getByRole("progressbar").element().getAttribute("aria-valuenow")).toBe("40");
    expect(screen.container.textContent).not.toContain("python -u");

    await row.click();
    await expect.element(row).toHaveAttribute("aria-expanded", "true");
    expect(screen.container.textContent).toContain(COMMAND);
    expect(screen.container.textContent).toContain("judged 40 of 200");
    expect(screen.container.textContent).toContain("Time limit: 30m");
  });

  it("shows the full command on hover", async () => {
    readsOutput();
    await using _screen = await render(rows([task]));
    await page
      .getByRole("button", { name: /triage memory queue/ })
      .first()
      .hover();
    await expect.element(page.getByText(COMMAND)).toBeVisible();
  });

  it("stops one command", async () => {
    readsOutput();
    calls.stop.mockResolvedValue({ _tag: "Success", value: undefined });
    await using _screen = await render(rows([task, { ...task, taskId: "bg-2" }]));
    await page
      .getByRole("button", { name: /^Stop: / })
      .nth(1)
      .click();
    expect(calls.stop.mock.calls[0]?.[0].input.taskId).toBe("bg-2");
  });

  it("says a dev server stays on, and copes with a provider that shares no output", async () => {
    calls.read.mockResolvedValue({ _tag: "Failure" });
    await using screen = await render(
      rows([{ ...task, description: "pnpm dev", command: "pnpm dev", service: true }]),
    );
    await expect.element(page.getByText("Run the app on this computer")).toBeVisible();
    await expect.element(page.getByText("Stays on until you stop it")).toBeVisible();
    await page
      .getByRole("button", { name: /Run the app/ })
      .first()
      .click();
    await expect.element(page.getByText("No output yet.")).toBeVisible();
    expect(screen.container.textContent).not.toContain("Time limit");
  });
});
