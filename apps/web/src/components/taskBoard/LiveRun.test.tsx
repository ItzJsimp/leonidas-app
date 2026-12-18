import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { LiveRunSteps, LiveRunStrip } from "./LiveRun";

const run = {
  taskId: "t1",
  threadId: "th1",
  agentId: "builder",
  startedAt: "2026-12-18T12:00:00Z",
  steps: ["Edited a.ts", "vp test run a.test.ts"],
};

describe("live run", () => {
  it("shows the agent and its latest step on the card", () => {
    const html = renderToStaticMarkup(<LiveRunStrip run={run} />);
    expect(html).toContain("builder");
    expect(html).toContain("vp test run a.test.ts");
    expect(html).not.toContain("Edited a.ts");
  });

  it("says Starting before the first step", () => {
    expect(renderToStaticMarkup(<LiveRunStrip run={{ ...run, steps: [] }} />)).toContain(
      "Starting",
    );
  });

  it("lists every step in the card detail", () => {
    const html = renderToStaticMarkup(<LiveRunSteps run={run} />);
    expect(html).toContain("Edited a.ts");
    expect(html).toContain("vp test run a.test.ts");
  });
});
