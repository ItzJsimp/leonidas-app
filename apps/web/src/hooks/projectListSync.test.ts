import type { ProjectListView } from "@t3tools/contracts/settings";
import { expect, it } from "vite-plus/test";
import { projectListStep } from "./projectListSync";

const separate: ProjectListView = {
  groupingMode: "separate",
  groupingOverrides: {},
  sortOrder: "updated_at",
};
const repository: ProjectListView = { ...separate, groupingMode: "repository" };

it("shares the desktop list first, and never the defaults of a phone", () => {
  const start = { server: null, synced: null };
  expect(projectListStep({ ...start, local: separate, isDesktop: true })).toEqual({
    do: "publish",
    view: separate,
  });
  expect(projectListStep({ ...start, local: repository, isDesktop: false }).do).toBe("nothing");
});

it("gives a phone the desktop list", () => {
  const input = { server: separate, local: repository, synced: null, isDesktop: false };
  expect(projectListStep(input)).toEqual({ do: "apply", view: separate });
});

it("shares a change the user makes on either device, and takes a change from the other one", () => {
  for (const isDesktop of [true, false]) {
    const here = { server: separate, synced: separate, local: repository, isDesktop };
    expect(projectListStep(here)).toEqual({ do: "publish", view: repository });
    const there = { server: repository, synced: separate, local: separate, isDesktop };
    expect(projectListStep(there)).toEqual({ do: "apply", view: repository });
  }
});
