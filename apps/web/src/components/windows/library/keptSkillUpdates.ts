import * as Schema from "effect/Schema";

import { useLocalStorage } from "~/hooks/useLocalStorage";

const KEY = "leonidas:skill-update-kept";
const KEPT = Schema.Record(Schema.String, Schema.String);
const NONE: Readonly<Record<string, string>> = {};
const MAX_KEPT = 200;

/**
 * The skills the user chose "Keep mine" for, with the core fingerprint they saw. The banner stays
 * hidden until core changes again. It lives on this device; no skill file is touched.
 */
export function useKeptSkillUpdates() {
  const [kept, setKept] = useLocalStorage(KEY, NONE, KEPT);
  const keepMine = (name: string, hash: string) =>
    setKept((all) => Object.fromEntries(Object.entries({ ...all, [name]: hash }).slice(-MAX_KEPT)));
  return { kept, keepMine };
}
