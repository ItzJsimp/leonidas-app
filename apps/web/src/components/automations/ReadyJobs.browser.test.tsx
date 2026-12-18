import { EnvironmentId, ScheduledTaskUpsertInput } from "@t3tools/contracts";
import * as Schema from "effect/Schema";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../test/render";

import { READY_JOBS, webAddress } from "./readyJobs.logic";

const mocks = vi.hoisted(() => ({
  upsert: vi.fn(),
  model: null as { instanceId: string; model: string } | null,
  scratchRoot: "/scratch" as string | null,
}));
vi.mock("@effect/atom-react", async (original) => ({
  ...(await original<typeof import("@effect/atom-react")>()),
  useAtomValue: (value: unknown) => value,
}));
vi.mock("../../state/server", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  ...{
    serverEnvironment: {
      providersValueAtom: () => [],
      upsertScheduledTask: { permissionAtom: () => true },
      runScheduledTaskNow: {},
    },
  },
}));
vi.mock("../../state/use-atom-command", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  ...{ useAtomCommand: () => mocks.upsert },
}));
vi.mock("../../state/entities", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  ...{ useProjects: () => [] },
}));
vi.mock("../../hooks/useSettings", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  ...{
    useEnvironmentSettings: () => ({ defaultRuntimeMode: "approval-required" }),
  },
}));
vi.mock("../../hooks/useScratchProject", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  ...{
    useScratchProject: () => ({
      openScratchProject: async () => ({ id: "scratch" }),
      scratchWorkspaceRootFor: () => mocks.scratchRoot,
    }),
  },
}));
vi.mock("../../hooks/useLocalStorage", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  ...{ useLocalStorage: () => ["~/AIOS", vi.fn()] },
}));
vi.mock("../../onboarding/useOnboardingChat", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  ...{
    useOnboardingChat: () => ({
      ensureFolderProject: async () => ({ ok: true, projectId: "folder" }),
    }),
  },
}));
vi.mock("../workspace/useActiveAiosWorkspace", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  ...{
    useActiveAiosWorkspace: () => ({ active: null }),
  },
}));
vi.mock("../mail/useMail", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  ...{
    useMailboxes: () => ({ data: { mailboxes: [], agentAccess: false }, isPending: false }),
  },
}));
vi.mock("../settings/scheduledTasksSettings.logic", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  ...{
    scheduledTaskDefaultModel: () => mocks.model,
  },
}));
vi.mock("../../providerInstances", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  ...{
    applyProviderInstanceSettings: () => [],
    deriveProviderInstanceEntries: () => [],
    sortProviderInstanceEntries: () => [],
  },
}));
vi.mock("../../teach/useAiName", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  ...{ useAiName: () => null },
}));
import { ReadyJobs } from "./ReadyJobs";

const onTurnedOn = vi.fn();

/** Each test starts from a clean state: an account, a scratch folder and a saving command. */
const view = (patch: Partial<typeof mocks> = {}) => {
  vi.clearAllMocks();
  Object.assign(mocks, {
    model: { instanceId: "codex", model: "test-model" },
    scratchRoot: "/scratch",
    ...patch,
  });
  mocks.upsert.mockResolvedValue({ _tag: "Success" });
  return render(
    <ReadyJobs environmentId={EnvironmentId.make("local")} tasks={[]} onTurnedOn={onTurnedOn} />,
  );
};

const turnOn = (screen: Awaited<ReturnType<typeof view>>, name: string) =>
  screen.getByRole("button", { name: `Turn on ${name}` }).click();

it("saves a real scheduled job when the user turns one on", async () => {
  await using screen = await view();
  await turnOn(screen, "Morning plan");
  await vi.waitFor(() => expect(mocks.upsert).toHaveBeenCalledTimes(1));
  const { input } = mocks.upsert.mock.calls[0]![0];
  Schema.decodeUnknownSync(ScheduledTaskUpsertInput)(input);
  expect(input).toMatchObject({
    title: "Morning plan",
    enabled: true,
    projectId: "scratch",
    runtimeMode: "approval-required",
    schedule: { type: "fixed_time", timeOfDay: "08:00", weekdays: [1, 2, 3, 4, 5] },
  });
  await vi.waitFor(() => expect(onTurnedOn).toHaveBeenCalledOnce());
});

it("uses the AI folder when the computer cannot run without a project", async () => {
  await using screen = await view({ scratchRoot: null });
  await turnOn(screen, "Morning plan");
  await vi.waitFor(() => expect(mocks.upsert).toHaveBeenCalledOnce());
  expect(mocks.upsert.mock.calls[0]![0].input.projectId).toBe("folder");
});

it("says an AI account is needed and saves nothing without one", async () => {
  await using screen = await view({ model: null });
  await turnOn(screen, "Morning plan");
  await vi.waitFor(() =>
    expect(document.body.textContent).toContain("This job needs an AI account."),
  );
  await expect.element(screen.getByRole("link", { name: "Connect one" })).toBeVisible();
  expect(mocks.upsert).not.toHaveBeenCalled();
});

it("asks for the address before it watches a page, and marks mail jobs", async () => {
  await using screen = await view();
  await turnOn(screen, "Watch a web page");
  await expect.element(screen.getByLabelText("Web page address")).toBeVisible();
  expect(mocks.upsert).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain("Mail is not connected.");
});

it("offers 8 jobs and accepts only web addresses", () => {
  expect(READY_JOBS.map((job) => job.group)).toEqual([
    ...Array(4).fill("Everyday"),
    ...Array(4).fill("Work"),
  ]);
  expect(webAddress("example.com/prices")).toBe("https://example.com/prices");
  expect(webAddress("file:///etc/passwd")).toBeNull();
  expect(webAddress("not a page")).toBeNull();
});
