function foldAsciiCase(value: string): string {
  return value.replace(/[A-Z]/g, (character) => character.toLowerCase());
}

function HighlightedSearchText(props: { text: string; query: string }) {
  const query = props.query.trim();
  if (query.length === 0) return props.text;

  const normalizedText = foldAsciiCase(props.text);
  const normalizedQuery = foldAsciiCase(query);
  const parts: Array<{
    readonly text: string;
    readonly highlighted: boolean;
    readonly start: number;
  }> = [];
  let cursor = 0;

  while (cursor < props.text.length) {
    const matchIndex = normalizedText.indexOf(normalizedQuery, cursor);
    if (matchIndex === -1) {
      parts.push({ text: props.text.slice(cursor), highlighted: false, start: cursor });
      break;
    }
    if (matchIndex > cursor) {
      parts.push({
        text: props.text.slice(cursor, matchIndex),
        highlighted: false,
        start: cursor,
      });
    }
    parts.push({
      text: props.text.slice(matchIndex, matchIndex + query.length),
      highlighted: true,
      start: matchIndex,
    });
    cursor = matchIndex + query.length;
  }

  return parts.map((part) =>
    part.highlighted ? (
      <mark className="bg-transparent font-semibold text-foreground" key={part.start}>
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
    <span className="truncate text-xs text-muted-foreground/85">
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
  };
}) {
  const { match } = props;
  const more = (match.matchCount ?? 1) - (match.secondMatch ? 2 : 1);
  return (
    <span className="flex min-w-0 flex-col">
      <ThreadSearchMatchLine {...match} />
      {match.secondMatch ? (
        <ThreadSearchMatchLine {...match.secondMatch} query={match.query} />
      ) : null}
      {more > 0 ? (
        <span className="text-xs text-muted-foreground/60">
          +{more} more {more === 1 ? "match" : "matches"}
        </span>
      ) : null}
    </span>
  );
}
