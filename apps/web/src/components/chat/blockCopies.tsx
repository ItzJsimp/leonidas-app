import type { ScopedThreadRef } from "@t3tools/contracts";
import { Check, Copy } from "lucide";
import { createContext, use } from "react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { useClientSettings } from "../../hooks/useSettings";
import { fnv1a32 } from "../../lib/diffRendering";
import { recordThreadBlockCopy, threadBlockCopiesLive } from "../../state/blockCopies";
import { useEnvironmentQuery } from "../../state/query";
import { useAtomCommand } from "../../state/use-atom-command";
import { formatDayAwareTimestamp } from "../../timestampFormat";
import { MorphIcon } from "../MorphIcon";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/** Set around an agent reply. Blocks outside it are not counted. */
export const BlockCopyScope = createContext<ScopedThreadRef | null>(null);

export function blockCopyHash(text: string): string {
  return `${fnv1a32(text).toString(36)}:${text.length}`;
}

/** The block source of a quote, without its `>` markers. */
export function quoteSource(markdown: string): string {
  return markdown.replace(/^[ \t]*> ?/gm, "").trim();
}

export function useRecordBlockCopy(): (text: string) => void {
  const threadRef = use(BlockCopyScope);
  const record = useAtomCommand(recordThreadBlockCopy);
  return (text: string) => {
    if (threadRef === null) return;
    void record({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, hash: blockCopyHash(text) },
    });
  };
}

/** The lasting "✓ 2" beside a copy button. Renders nothing for a block nobody copied. */
export function BlockCopyCount({ text }: { text: string }) {
  const threadRef = use(BlockCopyScope);
  return threadRef === null ? null : <ThreadBlockCopyCount threadRef={threadRef} text={text} />;
}

function ThreadBlockCopyCount({ threadRef, text }: { threadRef: ScopedThreadRef; text: string }) {
  const copies = useEnvironmentQuery(
    threadBlockCopiesLive({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId },
    }),
  ).data;
  const hash = blockCopyHash(text);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const copy = copies?.find((entry) => entry.hash === hash);
  if (!copy) return null;
  const times = copy.count === 1 ? "once" : `${copy.count} times`;
  const label = `Copied ${times}. Last: ${formatDayAwareTimestamp(copy.lastCopiedAt, timestampFormat)}`;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={label}
            data-thread-find-ignore=""
            className="inline-flex select-none items-center gap-0.5 px-1 text-muted-foreground text-xs tabular-nums"
          />
        }
      >
        <MorphIcon className="size-3" icon={Check} />
        {copy.count}
      </TooltipTrigger>
      <TooltipPopup side="top">{label}</TooltipPopup>
    </Tooltip>
  );
}

export function QuoteCopyActions({ source }: { source: string }) {
  const record = useRecordBlockCopy();
  const { copyToClipboard, isCopied } = useCopyToClipboard<void>({
    target: "quote",
    timeout: 1200,
    onCopy: () => record(source),
  });
  const label = isCopied ? "Copied" : "Copy quote";
  return (
    <span
      data-thread-find-ignore=""
      className="absolute top-0 right-0 flex select-none items-center gap-0.5"
    >
      <BlockCopyCount text={source} />
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost-muted"
              size="icon-xs"
              aria-label={label}
              onClick={() => copyToClipboard(source, undefined)}
            />
          }
        >
          <MorphIcon className="size-3" icon={isCopied ? Check : Copy} />
        </TooltipTrigger>
        <TooltipPopup side="top">{label}</TooltipPopup>
      </Tooltip>
    </span>
  );
}
