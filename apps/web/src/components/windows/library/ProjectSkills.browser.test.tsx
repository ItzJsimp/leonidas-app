import { page, userEvent } from "vite-plus/test/browser";
import { expect, it, vi } from "vite-plus/test";

import "~/index.css";

import { render } from "../../../../test/render";
import { ProjectSkills } from "./ProjectSkills";

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  settings: {
    projectSettingsOverrides: {
      "project-1": { replyStyle: "short", skillsOff: ["plan-my-time"] },
    },
  },
}));

vi.mock("~/hooks/useSettings", () => ({
  useEnvironmentSettings: () => mocks.settings,
  useUpdateEnvironmentSettings: () => mocks.update,
}));
vi.mock("~/hooks/useHandleNewThread", () => ({
  useHandleNewThread: () => ({ defaultProjectRef: { projectId: "project-1" } }),
}));
vi.mock("~/state/entities", () => ({
  useProjects: () => [{ id: "project-1", environmentId: "local", title: "leonidas-app" }],
}));
vi.mock("~/state/environments", () => {
  const skills = [
    ["grill-me", "Stress-test a plan with hard questions.", "plan"],
    ["plan-my-time", "Plan your day or week.", "plan"],
    ["diagnosing-bugs", "Find and fix hard bugs.", "build"],
    ["tdd", "Write the test first.", "build"],
  ].map(([name, description, job]) => ({ name, description, job, path: name, enabled: true }));
  return {
    usePrimaryEnvironmentId: () => "local",
    useEnvironmentProviders: () => new Map([["local", [{ skills }]]]),
  };
});

const skillSwitch = (name: string) =>
  page.getByRole("switch", { name: `Use ${name} in leonidas-app` });

it("switches one skill off for the chosen project and keeps its other settings", async () => {
  await using _screen = await render(
    <div className="bg-background p-4 text-foreground">
      <ProjectSkills />
    </div>,
  );

  await expect.element(skillSwitch("plan-my-time")).not.toBeChecked();
  await expect.element(page.getByText("3 on · 1 off here")).toBeVisible();

  await userEvent.click(skillSwitch("grill-me"));
  expect(mocks.update).toHaveBeenLastCalledWith({
    projectSettingsOverrides: {
      "project-1": { replyStyle: "short", skillsOff: ["plan-my-time", "grill-me"] },
    },
  });
});
