import { render } from "../../../test/render";
import { describe, expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import type { SidebarThreadSummary } from "../../types";
import { TooltipProvider } from "../ui/tooltip";
import type { SidebarSweepAction } from "./LeoSidebarListMarkers";
import { SidebarThreadRow } from "./LeoSidebarThreadRow";

// Row data and environment auth are not under test; the scope gate just has to pass so
// the lifecycle buttons render.
vi.mock("../../state/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../state/session")>()),
  useEnvironmentScope: () => true,
  readEnvironmentScope: () => true,
}));
vi.mock("../../state/query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../state/query")>()),
  useEnvironmentQuery: () => ({
    data: null,
    dataUpdatedAt: undefined,
    error: null,
    failure: null,
    isPending: false,
    isSuccess: false,
    refresh: () => {},
  }),
}));

const thread = {
  environmentId: "env-1",
  id: "thread-1",
  projectId: "proj-1",
  title: "Fix login",
  providerInstanceId: "codex",
  modelSelection: { instanceId: "codex", model: "gpt-5" },
  runtimeMode: "full-access",
  interactionMode: "default",
  branch: null,
  worktreePath: null,
  lineage: null,
  forkedFrom: null,
  activeProviderThreadId: null,
  latestRun: null,
  runtime: null,
  latestUserMessageAt: null,
  hasPendingApprovals: false,
  hasPendingUserInput: false,
  hasActionableProposedPlan: false,
  pendingBackgroundTasks: [],
  providerInstanceHistory: [],
  goal: null,
  itemCount: 0,
  visibleItemCount: 0,
  createdAt: "2026-11-19T10:00:00.000Z",
  updatedAt: "2026-11-19T10:00:00.000Z",
  archivedAt: null,
  settledOverride: null,
  settledAt: null,
  unsettledAt: null,
  snoozedUntil: null,
  snoozedAt: null,
  pinnedAt: "2026-11-19T10:00:00.000Z",
  pinOrderKey: "a0",
  activeOrderKey: "a0",
  pullRequests: [],
  linkedPullRequest: null,
  branchPullRequest: null,
} as unknown as SidebarThreadSummary;

// Same rule as axe nested-interactive: a role=button must not hold focusable children.
function countNestedInteractive(root: ParentNode): number {
  return [...root.querySelectorAll('[role="button"]')].filter((el) =>
    el.querySelector("button, a[href], input, select, textarea, [tabindex]"),
  ).length;
}

async function renderRow(input: {
  variant: "card" | "slim" | "calm";
  thread?: SidebarThreadSummary;
  variantAction: SidebarSweepAction;
  snoozeWakeLabelText?: string | null;
  onThreadClick?: () => void;
  onThreadActivate?: () => void;
  onContextMenu?: () => void;
}) {
  const noop = () => {};
  return render(
    <TooltipProvider delay={0}>
      <ul>
        <SidebarThreadRow
          thread={input.thread ?? thread}
          variant={input.variant}
          variantAction={input.variantAction}
          settlementSupported
          snoozeSupported
          pinningSupported
          isPinned
          dropVerb={null}
          dragOverPinned={false}
          sweepAction={null}
          snoozeWakeLabelText={input.snoozeWakeLabelText ?? null}
          wokeAt={null}
          isActive={false}
          openPullRequestsInRightPanel={false}
          jumpLabel={null}
          currentEnvironmentId={null}
          environmentLabel={null}
          environmentMachine="linux"
          scratchMachineLabel={null}
          project={null}
          projectDisplayName="Leonidas"
          providerEntryByInstanceId={new Map()}
          timestampFormat="locale"
          onThreadClick={input.onThreadClick ?? noop}
          onThreadActivate={input.onThreadActivate ?? noop}
          onStartRename={noop}
          onRenameTitleChange={noop}
          onCommitRename={noop}
          onCancelRename={noop}
          isRenaming={false}
          renamingTitle=""
          onContextMenu={input.onContextMenu ?? noop}
          onSettle={noop}
          onActionSweepStart={noop}
          onUnsettle={noop}
          onSnooze={noop}
          onUnsnooze={noop}
          onUnpin={noop}
          onAcknowledgeWoke={noop}
          changeRequestSnapshot={null}
          onChangeRequestSnapshot={noop}
        />
      </ul>
    </TooltipProvider>,
  );
}

describe("SidebarThreadRow accessibility", () => {
  it("keeps the card row's lifecycle buttons out of its role=button", async () => {
    await using screen = await renderRow({ variant: "card", variantAction: "settle" });
    expect(screen.container.querySelector('[data-testid="sidebar-row-card"]')).not.toBeNull();
    expect(countNestedInteractive(screen.container)).toBe(0);
  });

  it("opens the chat from the keyboard on the row button and from a click on the row", async () => {
    const onThreadActivate = vi.fn();
    const onThreadClick = vi.fn();
    await using screen = await renderRow({
      variant: "card",
      variantAction: "settle",
      onThreadActivate,
      onThreadClick,
    });
    const row = screen.container.querySelector<HTMLElement>('[data-testid="sidebar-row-card"]')!;
    row.focus();
    await userEvent.keyboard("{Enter}");
    expect(onThreadActivate).toHaveBeenCalledTimes(1);
    row.click();
    expect(onThreadClick).toHaveBeenCalledTimes(1);
  });

  const ran = (status: string, lastVisitedAt?: string) =>
    ({
      ...thread,
      lastVisitedAt,
      latestRun: { status, completedAt: "2026-11-19T10:00:00.000Z" },
    }) as unknown as SidebarThreadSummary;
  const check = (root: ParentNode) => root.querySelector(".lucide-circle-check");

  it("shows a finished chat as its check alone and still announces Done", async () => {
    await using screen = await renderRow({
      variant: "card",
      variantAction: "settle",
      thread: ran("completed"),
    });
    const label = screen.getByRole("status").element();
    expect(label.textContent).toBe("Done");
    expect(label.classList.contains("sr-only")).toBe(true);
    expect(check(screen.container)?.hasAttribute("data-unread")).toBe(false);
  });

  it("fills the check while the finish is unread", async () => {
    await using screen = await renderRow({
      variant: "card",
      variantAction: "settle",
      thread: ran("completed", "2026-11-19T09:00:00.000Z"),
    });
    expect(check(screen.container)?.hasAttribute("data-unread")).toBe(true);
  });

  it("shows no check on a stopped chat", async () => {
    await using screen = await renderRow({
      variant: "card",
      variantAction: "settle",
      thread: ran("interrupted", "2026-11-19T09:00:00.000Z"),
    });
    expect(check(screen.container)).toBeNull();
  });

  it("keeps the slim row's unsnooze button out of its role=button", async () => {
    await using screen = await renderRow({
      variant: "slim",
      variantAction: "unsnooze",
      snoozeWakeLabelText: "2h",
    });
    expect(screen.container.querySelector('[data-testid="sidebar-row-slim"]')).not.toBeNull();
    expect(countNestedInteractive(screen.container)).toBe(0);
  });

  it("keeps the slim row's unarchive button out of its role=button", async () => {
    await using screen = await renderRow({ variant: "slim", variantAction: "unsettle" });
    expect(countNestedInteractive(screen.container)).toBe(0);
  });

  it("shows only the title, the state and the time on a calm row", async () => {
    await using screen = await renderRow({
      variant: "calm",
      variantAction: "settle",
      thread: {
        ...ran("completed", "2026-11-19T09:00:00.000Z"),
        branch: "fix/login",
      } as SidebarThreadSummary,
    });
    // The row itself, without the hidden label behind it that a left swipe shows.
    const row = screen.container.querySelector('[data-testid="sidebar-row-calm"]')!;
    const text = row.parentElement!.cloneNode(true) as HTMLElement;
    text.querySelectorAll(".sr-only").forEach((node) => node.remove());
    const time = text.querySelector('[data-row-part="time"]')!.textContent!;
    expect(time).not.toBe("");
    expect(text.textContent).toBe(`Fix loginDone${time}`);
    expect(screen.container.querySelectorAll("button")).toHaveLength(0);
    expect(countNestedInteractive(screen.container)).toBe(0);
  });

  it("opens the chat and its menu from a calm row", async () => {
    const onThreadActivate = vi.fn();
    const onContextMenu = vi.fn();
    await using screen = await renderRow({
      variant: "calm",
      variantAction: "settle",
      onThreadActivate,
      onContextMenu,
    });
    const row = screen.container.querySelector<HTMLElement>('[data-testid="sidebar-row-calm"]')!;
    row.focus();
    await userEvent.keyboard("{Enter}");
    expect(onThreadActivate).toHaveBeenCalledTimes(1);
    await userEvent.click(row, { button: "right" });
    expect(onContextMenu).toHaveBeenCalledTimes(1);
  });
});
