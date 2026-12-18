import { splitThreadSearchTerms, threadSearchMoreCount } from "@t3tools/shared/threadSearch";

function HighlightedSearchText(props: { text: string; query: string }) {
  return splitThreadSearchTerms(props.text, props.query).map((part) =>
    part.highlighted ? (
      <mark
        className="rounded-sm bg-foreground/15 px-0.5 font-semibold text-foreground"
        key={part.start}
      >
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
};

function ThreadSearchMatchLine(props: ThreadSearchExcerptLine & { readonly query: string }) {
  const isUser = props.source === "user";
  return (
    <span className="truncate text-xs leading-5 text-muted-foreground/85">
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
        <ThreadSearchMatchLine {...match.secondMatch} query={match.query} />
      ) : null}
      {match.thirdMatch ? (
        <ThreadSearchMatchLine {...match.thirdMatch} query={match.query} />
      ) : null}
      {more > 0 ? (
        <span className="text-xs text-muted-foreground/60">
          +{more} more {more === 1 ? "match" : "matches"}
        </span>
      ) : null}
    </span>
  );
}
