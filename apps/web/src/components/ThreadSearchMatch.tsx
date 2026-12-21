import { splitThreadSearchTerms, threadSearchMoreCount } from "@t3tools/shared/threadSearch";
import { queueThreadFind } from "./chat/threadFindIntent";

function HighlightedSearchText(props: { text: string; query: string }) {
  return splitThreadSearchTerms(props.text, props.query).map((part) =>
    part.highlighted ? (
      <mark className="thread-search-mark rounded-sm px-0.5 font-semibold" key={part.start}>
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  );
}

type ThreadSearchExcerptLine = {
  readonly source: "user" | "assistant";
  readonly snippet: string;
  readonly messageId?: string | undefined;
};

function ThreadSearchMatchLine(
  props: ThreadSearchExcerptLine & {
    readonly query: string;
    readonly threadKey?: string | undefined;
  },
) {
  const isUser = props.source === "user";
  return (
    <span
      className="truncate text-xs leading-5 text-muted-foreground/85"
      // The row opens the thread. This click only picks which message it lands on.
      onClick={() => {
        if (props.threadKey) queueThreadFind(props.threadKey, props.query, props.messageId);
      }}
    >
      <span className={isUser ? "text-info-foreground" : "text-success-foreground"}>
        {isUser ? "You:" : "AI:"}
      </span>{" "}
      <HighlightedSearchText text={props.snippet} query={props.query} />
    </span>
  );
}

/** The best snippet, a second one when the thread has it, and a count of the rest. */
export function ThreadSearchMatchExcerpt(props: {
  match: ThreadSearchExcerptLine & {
    readonly query: string;
    /** The thread this row opens. Without it a snippet click does nothing extra. */
    readonly threadKey?: string | undefined;
    readonly matchCount?: number | undefined;
    readonly secondMatch?: ThreadSearchExcerptLine | undefined;
    readonly thirdMatch?: ThreadSearchExcerptLine | undefined;
  };
}) {
  const { match } = props;
  const more = threadSearchMoreCount(match);
  return (
    <span className="flex min-w-0 flex-col gap-0.5 pt-0.5">
      <ThreadSearchMatchLine {...match} />
      {match.secondMatch ? (
        <ThreadSearchMatchLine
          {...match.secondMatch}
          query={match.query}
          threadKey={match.threadKey}
        />
      ) : null}
      {match.thirdMatch ? (
        <ThreadSearchMatchLine
          {...match.thirdMatch}
          query={match.query}
          threadKey={match.threadKey}
        />
      ) : null}
      {more > 0 ? (
        <span className="text-xs text-muted-foreground/60">
          +{more} more {more === 1 ? "match" : "matches"}
        </span>
      ) : null}
    </span>
  );
}
