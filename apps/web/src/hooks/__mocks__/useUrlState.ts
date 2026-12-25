import { useState } from "react";

/** Local state in place of the URL, for tests that render a page without a router. */
export const useUrlText = (_key: string) => useState<string | undefined>();

export const useUrlChoice = <T extends string>(_key: string, _choices: readonly T[], fallback: T) =>
  useState<T>(fallback);

export const useUrlChoices = <T extends string>(_key: string, _choices: readonly T[]) =>
  useState<readonly T[]>([]);
