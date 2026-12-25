import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import {
  formatThreadLink,
  percentDecodedThreadLinkId,
  resolveThreadLinkRef,
} from "@t3tools/shared/threadLinks";
import { Link } from "@tanstack/react-router";
import { MessageSquareTextIcon } from "lucide-react";

import { useProject, useThreadRefs, useThreadShell } from "../../state/entities";
import { useThreadCosts } from "../../state/threadCosts";
import { ProjectFavicon } from "../ProjectFavicon";
import { HelperDot, HelperFacts } from "../projectChat/HelperFacts";
import { usePlaceHelperBeside } from "../projectChat/helperPane";
import { chatHelper } from "../projectChat/workTab.logic";
import { PreviewCard, PreviewCardPopup, PreviewCardTrigger } from "../ui/preview-card";

export function MarkdownThreadLink(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly label: string;
}) {
  const decodedId = percentDecodedThreadLinkId(props.threadId);
  const written = useThreadShell(scopeThreadRef(props.environmentId, props.threadId));
  const decoded = useThreadShell(
    written === null && decodedId !== null ? scopeThreadRef(props.environmentId, decodedId) : null,
  );
  const local = written ?? decoded;
  const refs = useThreadRefs(local === null);
  const remote = useThreadShell(
    local === null
      ? resolveThreadLinkRef(scopeThreadRef(props.environmentId, props.threadId), refs)
      : null,
  );
  const thread = local ?? remote;
  const environmentId = thread?.environmentId ?? props.environmentId;
  const threadId = thread?.id ?? props.threadId;
  const project = useProject(
    thread === null ? null : scopeProjectRef(environmentId, thread.projectId),
  );
  const placeHelperBeside = usePlaceHelperBeside();
  const title = thread?.title.trim() || props.label;
  const link = (
    <Link
      to="/$environmentId/$threadId"
      params={{ environmentId, threadId }}
      onClick={(event) => {
        // With a modifier key the link opens elsewhere, so this window keeps its layout.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        placeHelperBeside(scopeThreadRef(environmentId, threadId));
      }}
      title={thread === null ? "This chat is gone" : undefined}
      data-markdown-copy={formatThreadLink(threadId, title)}
    >
      <span
        className="ms-[0.25em] me-[0.2em] inline-flex size-[14px] [vertical-align:-0.125em]"
        aria-hidden
      >
        {project === null ? (
          <MessageSquareTextIcon className="block size-full shrink-0" />
        ) : (
          <ProjectFavicon project={project} className="size-full" />
        )}
      </span>
      {title}
    </Link>
  );
  if (thread === null) return link;
  // Touch has no hover: a tap opens the chat, which shows the same facts.
  return (
    <PreviewCard>
      <PreviewCardTrigger render={link} delay={350} closeDelay={120} />
      <PreviewCardPopup className="w-80 max-w-[calc(100vw-2rem)]">
        <ThreadLinkCard thread={thread} projectTitle={project?.title} />
      </PreviewCardPopup>
    </PreviewCard>
  );
}

/** Mounted only while the card is open, so a link costs no request until then. */
function ThreadLinkCard(props: {
  readonly thread: EnvironmentThreadShell;
  readonly projectTitle: string | undefined;
}) {
  const { thread } = props;
  const helper = chatHelper(thread);
  const costs = useThreadCosts(thread.environmentId, [thread.id]);
  return (
    <div className="flex min-w-0 flex-col gap-1.5 p-3">
      {props.projectTitle ? (
        <span className="truncate text-2xs text-muted-foreground">{props.projectTitle}</span>
      ) : null}
      <span className="flex min-w-0 items-baseline gap-2">
        <HelperDot state={helper.state} />
        <span className="min-w-0 text-sm font-medium leading-snug break-words">{helper.title}</span>
      </span>
      <HelperFacts
        environmentId={thread.environmentId}
        helper={helper}
        cost={costs.costOf(thread.id)?.withHelpers}
      />
    </div>
  );
}
