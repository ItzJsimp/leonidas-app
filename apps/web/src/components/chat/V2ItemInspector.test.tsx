import {
  EnvironmentId,
  type OrchestrationV2ProjectedTurnItem,
  type OrchestrationV2TurnItem,
  ThreadId,
  TurnItemId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  streams: false,
  detail: vi.fn(),
  commandOutput: vi.fn(),
}));
vi.mock("../../state/queries", () => ({ useTurnItemDetail: mocks.detail }));
vi.mock("../../state/v2ItemSupport", () => ({ useV2ItemSupport: () => ({}) }));
vi.mock("./CommandOutputPanel", () => ({
  useCommandOutputStreaming: () => mocks.streams,
  CommandOutputPanel: mocks.commandOutput,
}));
import { V2ItemInspector } from "./V2ItemInspector";

const threadId = ThreadId.make("thread");
const itemId = TurnItemId.make("item");
const at = DateTime.makeUnsafe("2026-12-22T00:00:00.000Z");
const base = {
  id: itemId,
  threadId,
  runId: null,
  nodeId: null,
  providerThreadId: null,
  providerTurnId: null,
  nativeItemRef: null,
  parentItemId: null,
  ordinal: 1,
  status: "completed" as const,
  title: null,
  startedAt: at,
  completedAt: at,
  updatedAt: at,
};
const fullOutput = `first line\n${"middle line\n".repeat(2_000)}last line`;

function expand(item: OrchestrationV2TurnItem): string {
  const projectedItem: OrchestrationV2ProjectedTurnItem = {
    position: 0,
    visibility: "local",
    sourceThreadId: threadId,
    sourceItemId: itemId,
    item,
  };
  return renderToStaticMarkup(
    <V2ItemInspector
      projectedItem={projectedItem}
      environmentId={EnvironmentId.make("env")}
      onOpenThread={() => {}}
      onOpenTurnDiff={() => {}}
    />,
  );
}

// The thread state never holds tool output, so an expanded row has to load it.
describe("expanding a settled tool whose output was withheld", () => {
  beforeEach(() => {
    mocks.streams = false;
    mocks.detail.mockReset().mockReturnValue({ data: null, error: null, isPending: false });
    mocks.commandOutput.mockReset().mockReturnValue(null);
  });

  it.each<OrchestrationV2TurnItem>([
    { ...base, type: "command_execution", input: "pnpm test", exitCode: 0 },
    { ...base, type: "dynamic_tool", toolName: "read_page", input: {} },
  ])("loads the full output of a $type", (item) => {
    mocks.detail.mockReturnValue({
      data: { item: { ...item, output: fullOutput } },
      error: null,
      isPending: false,
    });
    const html = expand({ ...item, outputOmitted: true } as OrchestrationV2TurnItem);
    expect(mocks.detail).toHaveBeenCalledWith(expect.objectContaining({ threadId, itemId }));
    expect(html).toContain(fullOutput);
  });

  it("streams a command's output where the server supports it", () => {
    mocks.streams = true;
    mocks.commandOutput.mockReturnValue(<div>{fullOutput}</div>);
    const html = expand({
      ...base,
      type: "command_execution",
      input: "pnpm test",
      exitCode: 0,
      outputOmitted: true,
    });
    expect(mocks.detail).toHaveBeenCalledWith(null);
    expect(html).toContain(fullOutput);
  });
});
