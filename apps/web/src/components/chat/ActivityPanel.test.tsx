import { RunId, type OrchestrationV2RunStatus } from "@t3tools/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { deriveAgentActivity } from "../../agentActivity";
import { ActivityPanel } from "./ActivityPanel";

const activity = deriveAgentActivity({ runId: RunId.make("run-1"), items: [], plan: null });

const panel = (status: OrchestrationV2RunStatus | null, live = false) =>
  renderToStaticMarkup(
    <ActivityPanel
      activity={activity}
      live={live}
      status={status}
      startedAt={null}
      onOpenFile={() => {}}
      onShowItem={() => {}}
    />,
  );

describe("ActivityPanel run outcome", () => {
  it("shows the green check only for a completed run", () => {
    const completed = panel("completed");
    expect(completed).toContain("Finished");
    expect(completed).toContain("text-success");
    for (const status of ["failed", "interrupted", "cancelled", "rolled_back", "queued"] as const) {
      const html = panel(status);
      expect(html, status).not.toContain("Finished");
      expect(html, status).not.toContain("text-success");
    }
  });

  it("names how the run ended", () => {
    expect(panel("failed")).toContain("Failed");
    expect(panel("interrupted")).toContain("Stopped");
    expect(panel("cancelled")).toContain("Stopped");
    expect(panel("queued")).toContain("Waiting");
  });

  it("does not invent a last action for a run that ended before it started", () => {
    expect(panel("failed")).not.toContain("Getting started");
    expect(panel("running", true)).toContain("Getting started");
  });
});
