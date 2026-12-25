import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";

import { useDetachedTab } from "~/components/twoState/detachedTab";

/**
 * One text value kept in the page URL, so a refresh or a shared link shows the same view.
 * A page in the left pane of the split keeps it locally, because the URL belongs to the chat.
 */
export function useUrlText(
  key: string,
): readonly [string | undefined, (next: string | undefined) => void] {
  const detached = useDetachedTab() !== null;
  const navigate = useNavigate();
  const inUrl = useSearch({
    strict: false,
    select: (search) => (search as Record<string, unknown>)[key],
  });
  const [local, setLocal] = useState<string | undefined>();
  const setInUrl = (next: string | undefined) =>
    void navigate({
      to: ".",
      search: ((previous: Record<string, unknown>) => ({ ...previous, [key]: next })) as never,
      replace: true,
    });
  if (detached) return [local, setLocal];
  return [typeof inUrl === "string" ? inUrl : undefined, setInUrl];
}

/** One of `choices` kept in the URL. The fallback leaves the URL clean. */
export function useUrlChoice<const T extends string>(
  key: string,
  choices: readonly T[],
  fallback: NoInfer<T>,
): readonly [T, (next: T) => void] {
  const [text, setText] = useUrlText(key);
  return [
    choices.find((choice) => choice === text) ?? fallback,
    (next) => setText(next === fallback ? undefined : next),
  ];
}

/** Any number of `choices` kept in the URL as one comma list. */
export function useUrlChoices<const T extends string>(
  key: string,
  choices: readonly T[],
): readonly [readonly T[], (next: readonly T[]) => void] {
  const [text, setText] = useUrlText(key);
  const picked = text?.split(",") ?? [];
  return [
    choices.filter((choice) => picked.includes(choice)),
    (next) => setText(next.length > 0 ? next.join(",") : undefined),
  ];
}
