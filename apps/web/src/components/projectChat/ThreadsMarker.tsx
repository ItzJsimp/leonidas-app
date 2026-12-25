import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef, ThreadId } from "@t3tools/contracts";
import { listThreadLinks, resolveThreadLinkRef } from "@t3tools/shared/threadLinks";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDownIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "~/components/ui/popover";
import { useEnvironmentThreadRefs, useQuietThreadShell } from "~/state/entities";
import { useThreadCosts, type ThreadCosts } from "~/state/threadCosts";

import { HelperDot, HelperFacts } from "./HelperFacts";
import { usePlaceHelperBeside } from "./helperPane";
import { useIsProjectChat } from "./useProjectChat";
import { chatHelper } from "./workTab.logic";

const NO_THREADS: ReadonlyArray<ThreadId> = [];

function MarkedThread(props: {
  readonly threadRef: ScopedThreadRef;
  readonly costs: ThreadCosts;
  readonly onOpen: (threadId: ThreadId) => void;
}) {
  const { threadRef } = props;
  const shell = useQuietThreadShell(threadRef);
  if (shell === null) return null;
  const helper = chatHelper(shell);
  return (
    <li className="px-1 pb-1">
      <button
        type="button"
        onClick={() => props.onOpen(threadRef.threadId)}
        className="flex min-h-7 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-xs font-medium outline-none transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring max-sm:min-h-11 pointer-coarse:min-h-11"
      >
        <HelperDot state={helper.state} />
        <span className="min-w-0 flex-1 truncate">{helper.title}</span>
      </button>
      <HelperFacts
        environmentId={threadRef.environmentId}
        helper={helper}
        cost={props.costs.costOf(threadRef.threadId)?.withHelpers}
        className="pl-5.5 pr-2"
      />
    </li>
  );
}

function MarkerList(props: { readonly threads: ReadonlyArray<ScopedThreadRef> }) {
  const navigate = useNavigate();
  const placeHelperBeside = usePlaceHelperBeside();
  const { environmentId } = props.threads[0]!;
  const costs = useThreadCosts(
    environmentId,
    props.threads.map((ref) => ref.threadId),
  );
  return (
    <ul>
      {props.threads.map((ref) => (
        <MarkedThread
          key={ref.threadId}
          threadRef={ref}
          costs={costs}
          onOpen={(threadId) => {
            placeHelperBeside(ref);
            void navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
          }}
        />
      ))}
    </ul>
  );
}

function Marker(props: {
  readonly threadRef: ScopedThreadRef;
  readonly linked: ReadonlyArray<ThreadId>;
}) {
  const { environmentId, threadId: ownId } = props.threadRef;
  const refs = useEnvironmentThreadRefs(environmentId);
  const [open, setOpen] = useState(false);
  // A link can hold an escaped id, and two spellings can name one chat. A deleted chat drops out.
  const found = props.linked.flatMap(
    (id) => resolveThreadLinkRef(scopeThreadRef(environmentId, id), refs) ?? [],
  );
  const threads = [...new Map(found.map((ref) => [ref.threadId, ref])).values()].filter(
    (ref) => ref.threadId !== ownId,
  );
  if (threads.length < 2) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            size="xs"
            variant="ghost-muted"
            className="-ml-2 mb-1 max-sm:min-h-11 pointer-coarse:min-h-11"
          />
        }
      >
        {threads.length} chats
        <ChevronDownIcon aria-hidden />
      </PopoverTrigger>
      <PopoverPopup align="start" width="md" padding="compact" aria-label="Chats in this message">
        {open ? <MarkerList threads={threads} /> : null}
      </PopoverPopup>
    </Popover>
  );
}

/** "3 chats" above a Project chat message that links two or more chats. It opens a list of them. */
export function ThreadsMarker(props: {
  readonly threadRef: ScopedThreadRef;
  readonly text: string;
}) {
  const inProjectChat = useIsProjectChat(props.threadRef);
  const linked = inProjectChat ? listThreadLinks(props.text) : NO_THREADS;
  return linked.length < 2 ? null : <Marker threadRef={props.threadRef} linked={linked} />;
}
