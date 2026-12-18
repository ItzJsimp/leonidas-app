import { useAtomValue } from "@effect/atom-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";

import { usePlacePrompt } from "~/components/taskBoard/DirectionSection";
import { cn } from "~/lib/utils";
import { sendUsageEvent } from "~/lib/usageAnalytics/sendUsageEvent";
import { primaryServerProvidersAtom } from "~/state/server";

import { fillAi } from "./guides";
import { STARTS, type Start, type StartAction, type StartPage } from "./startsData";
import { useAiName } from "./useAiName";

/** True when one enabled AI account is signed in. A chat start cannot run without it. */
export function useHasAiAccount(): boolean {
  const providers = useAtomValue(primaryServerProvidersAtom);
  return providers.some((provider) => provider.enabled && provider.auth.status === "authenticated");
}

/** The starts a page shows: those it can wire, with the connected accounts it has. */
export function visibleStarts(
  page: StartPage,
  options: {
    readonly actions?: Partial<Record<StartAction, () => void>> | undefined;
    readonly connected?: { readonly mail?: boolean; readonly calendar?: boolean } | undefined;
  } = {},
): readonly Start[] {
  const { actions = {}, connected = {} } = options;
  return STARTS[page].filter((start) => {
    if (start.action !== undefined && actions[start.action] === undefined) return false;
    if (start.needs !== undefined && connected[start.needs] !== true) return false;
    if (start.until !== undefined && connected[start.until] === true) return false;
    return true;
  });
}

/**
 * The ready-made starts for one page. Each row is one press: it opens a new chat with the words
 * typed and waits for send, goes to another page, or runs a control of this page. The page shows
 * this list only while it is empty.
 */
export function Starts(props: {
  readonly page: StartPage;
  /** The controls of this page. A start whose action is missing here does not show. */
  readonly actions?: Partial<Record<StartAction, () => void>>;
  readonly connected?: { readonly mail?: boolean; readonly calendar?: boolean };
  /** Page words that replace a start's chat words, by start id. */
  readonly prompts?: Readonly<Record<string, string>>;
  /** Extra room under the list. Use `pb-16` when the list ends the page, to clear the Help button. */
  readonly className?: string;
}) {
  const { page, actions, connected, prompts, className } = props;
  const ai = useAiName();
  const hasAi = useHasAiAccount();
  const navigate = useNavigate();
  const { place, notice } = usePlacePrompt();
  const starts = visibleStarts(page, { actions, connected });
  if (starts.length === 0) return null;
  const needsAi = starts.some((start) => start.prompt !== undefined);

  const press = (start: Start) => {
    sendUsageEvent("start_pressed", { page, start: start.id });
    if (start.prompt !== undefined) {
      void place(fillAi(prompts?.[start.id] ?? start.prompt, ai));
    } else if (start.route !== undefined) {
      const [path = "/", query] = start.route.split("?");
      void navigate({
        to: path as "/",
        ...(query ? { search: Object.fromEntries(new URLSearchParams(query)) as never } : {}),
      });
    } else if (start.action !== undefined) {
      actions?.[start.action]?.();
    }
  };

  return (
    <section aria-label="Ready-made starts" className={cn("flex flex-col gap-2", className)}>
      <h2 className="text-sm font-semibold">Start with one press</h2>
      <ul className="grid gap-2 @2xl:grid-cols-2">
        {starts.map((start) => {
          const blocked = start.prompt !== undefined && !hasAi;
          return (
            <li key={start.id}>
              <button
                type="button"
                disabled={blocked}
                onClick={() => press(start)}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-border bg-card p-3 text-left hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{fillAi(start.name, ai)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {fillAi(start.line, ai)}
                  </span>
                </span>
                <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          );
        })}
      </ul>
      {needsAi && !hasAi ? (
        <p role="status" className="text-xs">
          Some starts need an AI account.{" "}
          <Link to="/settings/providers" className="underline underline-offset-2">
            Connect one
          </Link>
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-xs text-muted-foreground">
          {notice}
        </p>
      ) : null}
    </section>
  );
}
