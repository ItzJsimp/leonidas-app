import {
  EnvironmentId,
  OrchestrationSearchThreadsInput,
  type OrchestrationSearchThreadsResult,
  type OrchestrationThreadSearchMatch,
} from "@t3tools/contracts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { AsyncResult, Atom } from "effect/reactivity";

export interface EnvironmentThreadSearchMatch extends OrchestrationThreadSearchMatch {
  readonly environmentId: EnvironmentId;
}

export interface ThreadSearchResultsState {
  readonly matches: ReadonlyArray<EnvironmentThreadSearchMatch>;
  readonly isLoading: boolean;
  /** Chats that match across all environments, before the limit. */
  readonly totalCount: number;
}

const ThreadSearchFilters = Schema.Struct({
  projectIds: OrchestrationSearchThreadsInput.fields.projectIds,
  after: OrchestrationSearchThreadsInput.fields.after,
  before: OrchestrationSearchThreadsInput.fields.before,
  sort: OrchestrationSearchThreadsInput.fields.sort,
  limit: OrchestrationSearchThreadsInput.fields.limit,
});
export type ThreadSearchFilters = typeof ThreadSearchFilters.Type;

const ThreadSearchKey = Schema.fromJsonString(
  Schema.Tuple([
    Schema.Array(EnvironmentId),
    OrchestrationSearchThreadsInput.fields.query,
    Schema.optionalKey(ThreadSearchFilters),
  ]),
);
const decodeThreadSearchKey = Schema.decodeUnknownOption(ThreadSearchKey);

export function makeThreadSearchKey(
  environmentIds: ReadonlyArray<EnvironmentId>,
  query: string,
  filters?: ThreadSearchFilters,
): string {
  const sortedEnvironmentIds = [...environmentIds].sort((left, right) => left.localeCompare(right));
  const hasFilters =
    filters !== undefined && Object.values(filters).some((value) => value !== undefined);
  return JSON.stringify(
    hasFilters
      ? [
          sortedEnvironmentIds,
          query,
          {
            ...filters,
            ...(filters.projectIds === undefined
              ? {}
              : {
                  projectIds: [...filters.projectIds].sort((left, right) =>
                    left.localeCompare(right),
                  ),
                }),
          },
        ]
      : [sortedEnvironmentIds, query],
  );
}

function parseThreadSearchKey(key: string) {
  return decodeThreadSearchKey(key);
}

export function threadSearchMatchKey(
  match: Pick<EnvironmentThreadSearchMatch, "environmentId" | "threadId">,
): string {
  return JSON.stringify([match.environmentId, match.threadId]);
}

export function createThreadSearchResultsAtomFamily<E>(options: {
  readonly getSearchAtom: (
    environmentId: EnvironmentId,
    query: string,
    filters?: ThreadSearchFilters,
  ) => Atom.Atom<AsyncResult.AsyncResult<OrchestrationSearchThreadsResult, E>>;
  readonly labelPrefix: string;
}) {
  return Atom.family((key: string) =>
    Atom.make((get): ThreadSearchResultsState => {
      const parsedKey = parseThreadSearchKey(key);
      if (Option.isNone(parsedKey)) {
        return { matches: [], isLoading: false, totalCount: 0 };
      }

      const [environmentIds, query, filters] = parsedKey.value;
      const matches: EnvironmentThreadSearchMatch[] = [];
      let isLoading = false;
      let totalCount = 0;

      for (const environmentId of environmentIds) {
        const result = get(options.getSearchAtom(environmentId, query, filters));
        isLoading ||= result.waiting;
        const value = Option.getOrNull(AsyncResult.value(result));
        if (value !== null) {
          totalCount += value.totalCount ?? value.matches.length;
          matches.push(
            ...value.matches.map((match) => ({
              ...match,
              environmentId,
            })),
          );
        }
      }

      return { matches, isLoading, totalCount };
    }).pipe(Atom.withLabel(`${options.labelPrefix}:${key}`)),
  );
}
