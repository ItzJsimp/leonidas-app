import { splitThreadSearchTerms, threadSearchMoreCount } from "@t3tools/shared/threadSearch";
import type { EnvironmentThreadSearchMatch } from "@t3tools/client-runtime/state/thread-search";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { cn } from "../../lib/cn";

type ExcerptLine = {
  readonly source: "user" | "assistant";
  readonly snippet: string;
};

function ThreadSearchMatchLine(
  props: ExcerptLine & {
    readonly query: string;
    readonly selected?: boolean;
    readonly compact?: boolean;
    readonly sidebar?: boolean;
  },
) {
  const isUser = props.source === "user";
  const parts = splitThreadSearchTerms(props.snippet, props.query);
  return (
    <Text
      className={cn(
        props.compact ? "text-sm" : "text-xs",
        props.selected
          ? "text-thread-selected-foreground-muted"
          : props.sidebar
            ? "text-drawer-foreground-muted"
            : "text-foreground-muted",
      )}
      numberOfLines={1}
    >
      <Text
        className={cn(
          props.compact ? "text-sm font-t3-medium" : "text-xs font-t3-medium",
          props.selected
            ? "text-thread-selected-foreground"
            : isUser
              ? props.sidebar
                ? "text-drawer-foreground-muted"
                : "text-foreground-secondary"
              : "text-adaptive-emerald-600-400",
        )}
      >
        {isUser ? "You:" : "AI:"}{" "}
      </Text>
      {parts.map((part) => (
        <Text
          className={cn(
            props.compact ? "text-sm" : "text-xs",
            part.highlighted && "font-t3-bold",
            props.selected
              ? "text-thread-selected-foreground"
              : part.highlighted
                ? props.sidebar
                  ? "text-drawer-foreground"
                  : "text-foreground"
                : props.sidebar
                  ? "text-drawer-foreground-muted"
                  : "text-foreground-muted",
          )}
          key={part.start}
        >
          {part.text}
        </Text>
      ))}
    </Text>
  );
}

/** The best snippet, a second and third when the chat has them, and a count of the rest. */
export function ThreadSearchMatchExcerpt(props: {
  readonly match: EnvironmentThreadSearchMatch;
  readonly query: string;
  readonly selected?: boolean;
  readonly compact?: boolean;
  readonly sidebar?: boolean;
}) {
  const { match, ...style } = props;
  const more = threadSearchMoreCount(match);
  return (
    <View>
      <ThreadSearchMatchLine {...style} source={match.source} snippet={match.snippet} />
      {match.secondMatch ? <ThreadSearchMatchLine {...style} {...match.secondMatch} /> : null}
      {match.thirdMatch ? <ThreadSearchMatchLine {...style} {...match.thirdMatch} /> : null}
      {more > 0 ? (
        <Text
          className={cn(
            props.compact ? "text-sm" : "text-xs",
            props.selected
              ? "text-thread-selected-foreground-muted"
              : props.sidebar
                ? "text-drawer-foreground-muted"
                : "text-foreground-muted",
          )}
          numberOfLines={1}
        >
          +{more} more {more === 1 ? "match" : "matches"}
        </Text>
      ) : null}
    </View>
  );
}
