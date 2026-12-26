import type { ProjectId, ScopedThreadRef, ThreadPullRequestLink } from "@t3tools/contracts";
import { resolveThreadCurrentPullRequestLink } from "@t3tools/shared/threadPullRequests";
import { type ReactElement, useState } from "react";

import { Button } from "~/components/ui/button";
import { useComposerDraftStore } from "~/composerDraftStore";
import { useOpenPrLink, usePullRequestPreviewTarget } from "~/lib/openPullRequestLink";
import { useRightPanelStore } from "~/rightPanelStore";
import { useUiStateStore } from "~/uiStateStore";

import { ComposerBanner } from "../chat/ComposerBanner";
import type { ComposerBannerStackContent } from "../chat/ComposerBannerStack";
import { MergePullRequestDialog } from "../pullRequest/MergePullRequestDialog";
import { PullRequestChecksPopover } from "../pullRequest/PullRequestChecksPopover";
import {
  allowedPullRequestMergeMethods,
  buildFixFindingsHandoff,
  buildResolveConflictsPrompt,
  handoffPrompt,
  resolvePullRequestMergeMethod,
  resolveThreadPanelPullRequestAction,
} from "../pullRequest/pullRequestDetail.logic";
import {
  pullRequestChecksState,
  PullRequestDiffStat,
  resolvePullRequestState,
} from "../pullRequest/pullRequestPresentation";
import { useLivePullRequest } from "../pullRequest/useLivePullRequest";
import {
  usePullRequestActionRunner,
  usePullRequestDefaultMergeMethodResolver,
} from "../pullRequest/usePullRequestActions";

const TOUCH = "max-sm:min-h-11 pointer-coarse:min-h-11";

/**
 * The row above a helper's message box while its open pull request waits for the user. The caller
 * leaves it out while the helper works, because the change is not final then.
 */
export function helperReviewBannerItem(
  threadRef: ScopedThreadRef,
  pullRequests: ReadonlyArray<ThreadPullRequestLink>,
): ComposerBannerStackContent | null {
  const link = resolveThreadCurrentPullRequestLink(pullRequests);
  if (link === null || (link.snapshot !== null && link.snapshot.state !== "open")) return null;
  return {
    id: `helper-review:${link.url}`,
    variant: "default",
    priority: "activity",
    content: <HelperReview threadRef={threadRef} link={link} />,
  };
}

/** The finished work of a helper: what changed, and the one next step for its pull request. */
function HelperReview(props: {
  readonly threadRef: ScopedThreadRef;
  readonly link: ThreadPullRequestLink;
}) {
  const { threadRef, link } = props;
  const { environmentId } = threadRef;
  const reference = usePullRequestPreviewTarget(environmentId, link.url)?.input ?? null;
  const { detail, refresh } = useLivePullRequest({
    environmentId,
    reference,
    knownState: link.snapshot?.state,
  });
  const { actionPending, perform } = usePullRequestActionRunner({
    environmentId,
    reference,
    onSuccess: refresh,
  });
  const [confirming, setConfirming] = useState(false);
  const openPrLink = useOpenPrLink(threadRef);
  const defaultMethod = usePullRequestDefaultMergeMethodResolver(
    environmentId,
    reference?.projectId ?? ("" as ProjectId),
  );

  // The saved snapshot fills the row until the live detail arrives, so nothing moves.
  const facts = detail ?? link.snapshot;
  const state = resolvePullRequestState(facts ?? { state: "open", isDraft: false });
  const action = resolveThreadPanelPullRequestAction(detail);
  const checks = detail === null ? null : pullRequestChecksState(detail.checks);
  const method = resolvePullRequestMergeMethod(
    allowedPullRequestMergeMethods(detail),
    null,
    defaultMethod(),
    useUiStateStore((store) => store.pullRequestMergeMethod),
  );
  if (confirming && action !== "merge") setConfirming(false);

  /** The helper did the work, so it gets the task: in its own message box, for the user to send. */
  const askHelper = (task: string) => {
    const drafts = useComposerDraftStore.getState();
    const prompt = drafts.getComposerDraft(threadRef)?.prompt ?? "";
    if (prompt.includes(task)) return;
    drafts.setPrompt(threadRef, handoffPrompt({ prompt, lastHandoffPrompt: undefined }, task));
  };

  let next: ReactElement | null = null;
  if (detail !== null && action === "merge") {
    next = (
      <Button
        size="xs"
        className={TOUCH}
        disabled={actionPending}
        onClick={() => setConfirming(true)}
      >
        Merge #{link.number}
      </Button>
    );
  } else if (detail !== null && action === "ready") {
    next = (
      <Button
        size="xs"
        className={TOUCH}
        disabled={actionPending}
        onClick={() => void perform("ready")}
      >
        Mark #{link.number} ready
      </Button>
    );
  } else if (detail !== null && action === "resolve") {
    next = (
      <Button
        size="xs"
        className={TOUCH}
        onClick={() => askHelper(buildResolveConflictsPrompt(detail))}
      >
        Ask to fix conflicts
      </Button>
    );
  } else if (detail !== null && action === "fix") {
    next = (
      <Button
        size="xs"
        className={TOUCH}
        onClick={() =>
          askHelper(
            buildFixFindingsHandoff({
              ...detail,
              reviewThreads: [],
              comments: [],
              commentsTruncated: false,
            }).prompt,
          )
        }
      >
        Ask to fix checks
      </Button>
    );
  }

  return (
    <section aria-label={`Pull request ${link.number}`} data-helper-review>
      <ComposerBanner.Row layout="wrap-actions">
        <ComposerBanner.Icon>
          <state.Icon className={state.toneClassName} />
        </ComposerBanner.Icon>
        <ComposerBanner.Content className="gap-2 whitespace-nowrap tabular-nums">
          {facts?.state === "open" ? null : <span className="font-medium">{state.label}</span>}
          {facts?.changedFiles === undefined ? null : (
            <span className="font-medium">
              {facts.changedFiles} {facts.changedFiles === 1 ? "file" : "files"}
            </span>
          )}
          <PullRequestDiffStat
            additions={facts?.additions ?? 0}
            deletions={facts?.deletions ?? 0}
          />
          {detail !== null && checks !== null && checks !== "passing" ? (
            <PullRequestChecksPopover
              checksState={checks}
              checks={detail.checks}
              threadRef={threadRef}
              variant="count"
              render={<Button size="xs" variant="ghost" className={TOUCH} />}
            />
          ) : null}
        </ComposerBanner.Content>
        <ComposerBanner.Actions>
          <Button
            size="xs"
            variant="outline"
            className={TOUCH}
            onClick={(event) => {
              if (reference === null) return void openPrLink(event, link.url);
              useRightPanelStore.getState().openPullRequest(threadRef, {
                projectId: reference.projectId,
                host: link.host,
                repository: reference.repository,
                number: reference.number,
                url: link.url,
                detailTab: "code",
              });
            }}
          >
            Review changes
          </Button>
          {next}
        </ComposerBanner.Actions>
      </ComposerBanner.Row>
      {detail !== null && action === "merge" ? (
        <MergePullRequestDialog
          open={confirming}
          onOpenChange={setConfirming}
          pullRequest={detail}
          method={method}
          disabled={actionPending}
          onMerge={() => void perform("merge", method)}
        />
      ) : null}
    </section>
  );
}
