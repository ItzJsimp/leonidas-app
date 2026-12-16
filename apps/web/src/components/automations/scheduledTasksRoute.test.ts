import { isRedirect } from "@tanstack/react-router";
import { describe, expect, it } from "vite-plus/test";

import { Route } from "../../routes/_chat.settings.scheduled-tasks";

function redirectFor(search: Record<string, unknown>) {
  try {
    (Route.options.beforeLoad as (ctx: unknown) => void)({ search });
  } catch (thrown) {
    if (isRedirect(thrown)) return thrown.options;
    throw thrown;
  }
  throw new Error("The old Scheduled tasks route did not redirect.");
}

describe("old Scheduled tasks route", () => {
  it("sends a link with a job to that job on Automations", () => {
    expect(redirectFor({ environmentId: "env-1", taskId: "task-1" })).toMatchObject({
      to: "/automations",
      search: { id: "agent:env-1:task-1" },
      replace: true,
    });
  });

  it("sends a link with no job to Automations", () => {
    expect(redirectFor({})).toMatchObject({ to: "/automations", search: {}, replace: true });
  });
});
