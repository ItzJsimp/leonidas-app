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

type CopyButtonProps = {
  text: string;
  label: string;
  /** True for the short moment after a click. */
  flashing: boolean;
  onClick: () => void;
};

/** A block's copy button. A copied block keeps a check, and the hover card says how often. */
export function BlockCopyButton(props: CopyButtonProps) {
  const threadRef = use(BlockCopyScope);
  return threadRef === null ? (
    <CopyButtonView {...props} />
  ) : (
    <CountedCopyButton {...props} threadRef={threadRef} />
  );
}

function CountedCopyButton({
  threadRef,
  ...props
}: CopyButtonProps & { threadRef: ScopedThreadRef }) {
  const copies = useEnvironmentQuery(
    threadBlockCopiesLive({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId },
    }),
  ).data;
  const hash = blockCopyHash(props.text);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const copy = copies?.find((entry) => entry.hash === hash);
  if (!copy) return <CopyButtonView {...props} />;
  const times = copy.count === 1 ? "once" : `${copy.count} times`;
  const history = `Copied ${times}. Last: ${formatDayAwareTimestamp(copy.lastCopiedAt, timestampFormat)}`;
  return <CopyButtonView {...props} history={history} />;
}

function CopyButtonView({
  label,
  flashing,
  onClick,
  history,
}: CopyButtonProps & { history?: string }) {
  const action = flashing ? "Copied" : label;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost-muted"
            size="icon-xs"
            aria-label={history ? `${action}. ${history}` : action}
            onClick={onClick}
          />
        }
      >
        <MorphIcon className="size-3" icon={flashing || history ? Check : Copy} />
      </TooltipTrigger>
      <TooltipPopup side="top">
        {action}
        {history ? <span className="block text-muted-foreground">{history}</span> : null}
      </TooltipPopup>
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
  return (
    <span data-thread-find-ignore="" className="absolute top-0 right-0 flex select-none">
      <BlockCopyButton
        text={source}
        label="Copy quote"
        flashing={isCopied}
        onClick={() => copyToClipboard(source, undefined)}
      />
    </span>
  );
}
