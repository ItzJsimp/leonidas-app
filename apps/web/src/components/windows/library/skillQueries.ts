import { WS_METHODS, type EnvironmentId } from "@t3tools/contracts";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcQueryAtomFamily,
} from "@t3tools/client-runtime/state/runtime";

import { connectionAtomRuntime } from "~/connection/runtime";
import { useEnvironmentQuery } from "~/state/query";

import type { MissingNeeds } from "./skillHome";

const readSkillQuery = createEnvironmentRpcQueryAtomFamily(connectionAtomRuntime, {
  label: "environment-data:skills:read",
  tag: WS_METHODS.projectsReadSkill,
  staleTimeMs: 30_000,
  idleTtlMs: 5 * 60_000,
});

const NONE: MissingNeeds = {};

/** The `needs` each skill is missing in the AIOS folder; empty until the server answers. */
export function useMissingNeeds(environmentId: EnvironmentId | null, root: string | null) {
  const query = useEnvironmentQuery(
    environmentId && root ? readSkillQuery({ environmentId, input: { cwd: root } }) : null,
  );
  return query.data?.missing ?? NONE;
}

const NO_UPDATES: Readonly<Record<string, string>> = {};

/** Edited skills with a newer core version: name to the core fingerprint. Empty until the server answers. */
export function useSkillUpdates(environmentId: EnvironmentId | null, root: string | null) {
  const query = useEnvironmentQuery(
    environmentId && root ? readSkillQuery({ environmentId, input: { cwd: root } }) : null,
  );
  return { updates: query.data?.updates ?? NO_UPDATES, refresh: query.refresh };
}

/** One skill's SKILL.md text, library entry and needs. Null input reads nothing. */
export function useSkillDetail(
  environmentId: EnvironmentId | null,
  root: string | null,
  skill: { readonly name: string; readonly path: string } | null,
) {
  return useEnvironmentQuery(
    environmentId && root && skill
      ? readSkillQuery({
          environmentId,
          input: { cwd: root, skill: { name: skill.name, path: skill.path } },
        })
      : null,
  );
}

/** One sentence, or a change to the current draft, in; a skill draft out. It writes nothing. */
export const draftSkillCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:skills:draft",
  tag: WS_METHODS.projectsDraftSkill,
});

/** Writes the skill into this project or every connected engine's skill folder. */
export const saveSkillCommand = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:skills:save",
  tag: WS_METHODS.projectsSaveSkill,
});
