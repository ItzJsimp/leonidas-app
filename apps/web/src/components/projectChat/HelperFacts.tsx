import type { CostEstimate, EnvironmentId, ThreadPullRequestLink } from "@t3tools/contracts";
import {
  threadPullRequestKeyOf,
  visibleThreadPullRequests,
} from "@t3tools/shared/threadPullRequests";

import { usePullRequestPreviewTarget } from "~/lib/openPullRequestLink";
import { cn } from "~/lib/utils";

import { PullRequestLinkPreview } from "../pullRequest/PullRequestLinkPreview";
import { resolvePullRequestState } from "../pullRequest/pullRequestPresentation";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { costText } from "./helperCost.logic";
import type { WorkHelper } from "./workTab.logic";

export const HELPER_STATE: Record<
  WorkHelper["state"],
  { readonly dot: string; readonly label: string }
> = {
  approval: { dot: "bg-warning", label: "Needs your approval" },
  question: { dot: "bg-warning", label: "Has a question" },
  failed: { dot: "bg-destructive", label: "Failed" },
  blocked: { dot: "bg-warning", label: "Blocked" },
  working: { dot: "bg-state", label: "Working" },
  idle: { dot: "bg-muted-foreground/50", label: "Not running" },
};

export function HelperDot({ state }: { readonly state: WorkHelper["state"] }) {
  return (
    <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", HELPER_STATE[state].dot)} />
  );
}

/** A pull request number that opens it on its site, with the shared hover card. */
function HelperPullRequest(props: {
  readonly environmentId: EnvironmentId;
  readonly link: ThreadPullRequestLink;
}) {
  const { link } = props;
  const target = usePullRequestPreviewTarget(props.environmentId, link.url);
  const state = link.snapshot === null ? null : resolvePullRequestState(link.snapshot);
  const Icon = state?.Icon ?? PullRequestGlyph.pullRequest;
  const anchor = (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Pull request ${link.number}${state ? `, ${state.label}` : ""}`}
      className="inline-flex items-center gap-1 rounded-sm tabular-nums outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-sm:min-h-11 max-sm:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
    >
      <Icon aria-hidden className={cn("size-3 shrink-0", state?.toneClassName)} />#{link.number}
    </a>
  );
  return target === null ? (
    anchor
  ) : (
    <PullRequestLinkPreview link={anchor} originalUrl={link.url} target={target} />
  );
}

/** One muted line about a helper: state, model and effort, cost, pull requests. */
export function HelperFacts(props: {
  readonly environmentId: EnvironmentId;
  readonly helper: Pick<WorkHelper, "state" | "model" | "pullRequests">;
  readonly cost: CostEstimate | undefined;
  /** Off where the state already stands beside this line. */
  readonly showState?: boolean;
  readonly className?: string;
}) {
  const { helper } = props;
  const facts = [
    props.showState === false ? null : HELPER_STATE[helper.state].label,
    helper.model,
    costText(props.cost),
  ].filter(Boolean);
  const pullRequests = visibleThreadPullRequests(helper.pullRequests);
  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-2 text-2xs text-muted-foreground tabular-nums",
        props.className,
      )}
    >
      <span className="min-w-0 break-words text-pretty">{facts.join(" · ")}</span>
      {pullRequests.length > 0 ? (
        <span className="flex min-w-0 flex-wrap items-center gap-x-2">
          {pullRequests.map((link) => (
            <HelperPullRequest
              key={threadPullRequestKeyOf(link)}
              environmentId={props.environmentId}
              link={link}
            />
          ))}
        </span>
      ) : null}
    </div>
  );
}
