import { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { expect, it, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

const state = vi.hoisted(() => ({ detail: {} as Record<string, unknown> }));

vi.mock(import("~/state/query"), async (importOriginal) => ({
  ...(await importOriginal()),
  useEnvironmentQuery: ((query: unknown) => ({
    data: query === null ? null : state.detail,
    error: null,
    isPending: false,
  })) as never,
}));

import { render } from "../../../test/render";
import { PullRequestLinkPreview } from "./PullRequestLinkPreview";

const url = "https://github.com/Acme/App/pull/60";
const detail = {
  url,
  repository: "acme/app",
  number: 60,
  title: "Project chat shows its work",
  author: { login: "octocat", name: "Octo Cat", avatarUrl: null },
  state: "merged",
  isDraft: false,
  createdAt: "2026-01-02T00:00:00.000Z",
  additions: 592,
  deletions: 17,
  changedFiles: 21,
};

async function hoverCard(overrides: Record<string, unknown> = {}) {
  state.detail = { ...detail, ...overrides };
  const screen = await render(
    <PullRequestLinkPreview
      link={<a href={url}>PR 60</a>}
      originalUrl={url}
      target={{
        environmentId: EnvironmentId.make("environment"),
        input: { projectId: ProjectId.make("project"), repository: "acme/app", number: 60 },
      }}
    />,
  );
  await screen.getByRole("link", { name: "PR 60" }).hover();
  await expect.element(page.getByText("Project chat shows its work")).toBeVisible();
  return screen;
}

it("sums up the pull request on hover", async () => {
  await using _screen = await hoverCard();
  for (const text of ["Acme/App #60", "octocat", "+592", "-17", "21 files", "Merged"]) {
    await expect.element(page.getByText(text, { exact: true })).toBeVisible();
  }
});

it("leaves out counts that the host does not report", async () => {
  await using _screen = await hoverCard({
    state: "open",
    additions: 0,
    deletions: 0,
    changedFiles: 0,
  });
  await expect.element(page.getByText("Open", { exact: true })).toBeVisible();
  expect(page.getByText(/files?$/).query()).toBeNull();
  expect(page.getByText("+0").query()).toBeNull();
});
