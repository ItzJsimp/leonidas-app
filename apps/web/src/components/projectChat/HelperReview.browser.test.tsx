import "~/index.css";

import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../../../test/render";

const state = vi.hoisted(() => ({
  detail: null as object | null,
  perform: vi.fn(),
}));

vi.mock("~/lib/openPullRequestLink", () => ({
  useOpenPrLink: () => vi.fn(),
  usePullRequestPreviewTarget: () => ({
    environmentId: "env",
    input: { projectId: "project", host: "github.com", repository: "corner/bakery", number: 43 },
  }),
}));
vi.mock("../pullRequest/useLivePullRequest", () => ({
  useLivePullRequest: () => ({ detail: state.detail, refresh: () => {} }),
}));
vi.mock("../pullRequest/usePullRequestActions", () => ({
  usePullRequestActionRunner: () => ({ actionPending: false, perform: state.perform }),
  usePullRequestDefaultMergeMethodResolver: () => () => "squash",
}));

import { useComposerDraftStore } from "~/composerDraftStore";
import { selectActiveRightPanelSurface, useRightPanelStore } from "~/rightPanelStore";

import { ComposerBannerStack } from "../chat/ComposerBannerStack";
import { helperReviewBannerItem } from "./HelperReview";

const threadRef = { environmentId: EnvironmentId.make("env"), threadId: ThreadId.make("helper") };
const snapshot = { state: "open", isDraft: false, changedFiles: 3, additions: 61, deletions: 4 };
const link = (fields: object = {}) =>
  ({
    host: "github.com",
    repository: "corner/bakery",
    number: 43,
    url: "https://github.com/corner/bakery/pull/43",
    source: "agent",
    linkedAt: "2026-12-26T00:00:00.000Z",
    stack: null,
    snapshot: { ...snapshot, ...fields },
  }) as never;
const check = (status: string) => ({ name: "CI", status, description: null, url: null });
const detail = (fields: object = {}) => ({
  ...snapshot,
  projectId: ProjectId.make("project"),
  number: 43,
  title: "Speed up the menu page",
  url: "https://github.com/corner/bakery/pull/43",
  headBranch: "menu-speed",
  baseBranch: "main",
  mergeability: "mergeable",
  checks: [check("success")],
  capabilities: { actions: ["merge", "ready"], mergeMethods: ["merge", "squash"] },
  viewerPermissions: { actions: ["merge", "ready"] },
  mergeCapabilities: { merge: true, squash: true, rebase: false },
  ...fields,
});

function Row(props: { readonly link?: never }) {
  const banner = helperReviewBannerItem(threadRef, [props.link ?? link()]);
  return <ComposerBannerStack items={banner === null ? [] : [banner]} />;
}
const drafts = () => useComposerDraftStore.getState();
const prompt = () => drafts().getComposerDraft(threadRef)?.prompt ?? "";
const row = page.getByRole("region", { name: "Pull request 43" });
const button = (name: string) => page.getByRole("button", { name, exact: true });

const given = (fields: object = {}) => {
  state.detail = detail(fields);
  drafts().setPrompt(threadRef, "");
  state.perform.mockReset();
};

it("shows what changed, opens the changes, and merges only after a second yes", async () => {
  given();
  await using _screen = await render(<Row />);
  await expect.element(row.getByText("3 files")).toBeVisible();
  await expect.element(row.getByText("+61")).toBeVisible();
  await button("Review changes").click();
  expect(
    selectActiveRightPanelSurface(useRightPanelStore.getState().byThreadKey, threadRef),
  ).toMatchObject({ kind: "pull-request", number: 43, detailTab: "code" });
  await button("Merge #43").click();
  await expect.element(page.getByRole("heading", { name: "Merge #43 into main?" })).toBeVisible();
  await button("Cancel").click();
  expect(state.perform).not.toHaveBeenCalled();
  await button("Merge #43").click();
  await button("Squash and merge").click();
  expect(state.perform).toHaveBeenCalledExactlyOnceWith("merge", "squash");
});

it("asks the helper to fix failed checks, in its message box", async () => {
  given({ checks: [check("failure")] });
  drafts().setPrompt(threadRef, "Use the small photo.");
  await using _screen = await render(<Row />);
  await expect.element(row.getByText("1 failed")).toBeVisible();
  await button("Ask to fix checks").click();
  const once = prompt();
  expect(once).toMatch(/^Use the small photo\.\n\n[^]*CI/);
  await button("Ask to fix checks").click();
  expect(prompt()).toBe(once);
});

it("offers the step that comes before a merge", async () => {
  given({ isDraft: true });
  await using screen = await render(<Row />);
  await button("Mark #43 ready").click();
  expect(state.perform).toHaveBeenCalledExactlyOnceWith("ready");
  state.detail = detail({ mergeability: "conflicting" });
  await screen.rerender(<Row link={link({ title: "again" })} />);
  await expect.element(button("Ask to fix conflicts")).toBeVisible();
  state.detail = detail({ checks: [check("pending")] });
  await screen.rerender(<Row link={link({ title: "and again" })} />);
  await expect.element(row.getByText("0/1 checks")).toBeVisible();
  await expect.element(button("Merge #43")).not.toBeInTheDocument();
});

it("goes away after a merge", async () => {
  given();
  await using screen = await render(<Row />);
  await expect.element(row).toBeVisible();
  await screen.rerender(<Row link={link({ state: "merged" })} />);
  await expect.element(row).not.toBeInTheDocument();
});
