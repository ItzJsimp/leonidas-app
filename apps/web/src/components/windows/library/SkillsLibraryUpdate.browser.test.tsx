import "~/index.css";

import { page } from "vite-plus/test/browser";
import { expect, it, vi } from "vite-plus/test";

import { render } from "../../../../test/render";
import { SkillsLibrary } from "./SkillsLibrary";

vi.mock("~/state/environments", () => {
  const skills = [
    ["grill-me", "Stress-test a plan with hard questions."],
    ["plan-my-time", "Plan your day or week."],
    ["implement", "Build the next ticket."],
  ].map(([name, description]) => ({
    name,
    description,
    path: `/aios/.agents/skills/${name}/SKILL.md`,
    enabled: true,
    job: "plan",
  }));
  return {
    usePrimaryEnvironmentId: () => "local",
    useEnvironmentProviders: () => new Map([["local", [{ skills }]]]),
  };
});
vi.mock("~/state/entities", () => ({ useServerConfigs: () => new Map([["local", {}]]) }));
vi.mock("~/components/workspace/useActiveAiosWorkspace", () => ({
  useActiveAiosWorkspace: () => ({ active: { root: "/aios" }, environmentId: "local" }),
}));
vi.mock("~/components/taskBoard/DirectionSection", () => ({
  usePlacePrompt: () => ({ place: vi.fn(), notice: null }),
}));
vi.mock("~/teach/Starts", () => ({ Starts: () => null }));
vi.mock("./skillQueries", () => ({
  useMissingNeeds: () => ({ "plan-my-time": ["scripts/New-Plan.ps1"] }),
  useSkillUpdates: () => ({ updates: { "grill-me": "hash-2" }, refresh: vi.fn() }),
  useSkillDetail: () => ({ data: undefined, isPending: true, refresh: vi.fn() }),
}));

it("marks an edited skill that has a newer core version, and counts it", async () => {
  localStorage.clear();
  localStorage.setItem("leonidas:skill-menu-starred", JSON.stringify(["grill-me"]));
  await page.viewport(728, 700);
  await using _screen = await render(
    <div className="bg-background p-4 text-foreground">
      <SkillsLibrary tabs={[{ id: "skills", label: "Library" }]} onSelectTab={vi.fn()} />
    </div>,
  );
  await expect.element(page.getByText("1 update", { exact: false })).toBeVisible();
  await expect.element(page.getByText("Update", { exact: true })).toBeVisible();
});

it("hides the mark once the user chose Keep mine for that core version", async () => {
  localStorage.setItem("leonidas:skill-menu-starred", JSON.stringify(["grill-me"]));
  localStorage.setItem("leonidas:skill-update-kept", JSON.stringify({ "grill-me": "hash-2" }));
  await using screen = await render(
    <SkillsLibrary tabs={[{ id: "skills", label: "Library" }]} onSelectTab={vi.fn()} />,
  );
  await expect.element(page.getByRole("button", { name: /Grill Me/ })).toBeVisible();
  expect(page.getByText("Update", { exact: true }).query()).toBeNull();
  void screen;
  localStorage.clear();
});

it("lists only the skills that need setup from the header link", async () => {
  localStorage.clear();
  await using _screen = await render(
    <SkillsLibrary tabs={[{ id: "skills", label: "Library" }]} onSelectTab={vi.fn()} />,
  );
  await page.getByRole("button", { name: "1 needs setup" }).click();
  await expect.element(page.getByRole("button", { name: /Plan My Time/ })).toBeVisible();
  expect(page.getByRole("button", { name: /Implement/ }).query()).toBeNull();
});
