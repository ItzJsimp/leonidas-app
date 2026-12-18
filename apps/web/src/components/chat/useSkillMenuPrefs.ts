import {
  DEFAULT_SKILL_MENU_VIEW,
  SKILL_MENU_VIEWS,
  type SkillMenuView,
} from "@t3tools/client-runtime/skillMenu";
import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";

const VIEW_KEY = "leonidas:skill-menu-view";
const STARRED_KEY = "leonidas:skill-menu-starred";
const RECENT_KEY = "leonidas:skill-menu-recent";
const NAMES = Schema.Array(Schema.String);
const MAX_RECENT = 20;
const NO_NAMES: ReadonlyArray<string> = [];

/**
 * What the skills menu remembers on this device: the chosen view, the starred skills and the
 * skills used lately (newest first). The view is one choice for every project.
 */
export function useSkillMenuPrefs() {
  const [storedView, setStoredView] = useLocalStorage(
    VIEW_KEY,
    DEFAULT_SKILL_MENU_VIEW as string,
    Schema.String,
  );
  const [starred, setStarred] = useLocalStorage(STARRED_KEY, NO_NAMES, NAMES);
  const [recent, setRecent] = useLocalStorage(RECENT_KEY, NO_NAMES, NAMES);

  const view: SkillMenuView =
    SKILL_MENU_VIEWS.find((entry) => entry.id === storedView)?.id ?? DEFAULT_SKILL_MENU_VIEW;

  const toggleStar = (name: string) =>
    setStarred((names) =>
      names.includes(name) ? names.filter((entry) => entry !== name) : [name, ...names],
    );
  const markUsed = (name: string) =>
    setRecent((names) => [name, ...names.filter((entry) => entry !== name)].slice(0, MAX_RECENT));

  return { view, setView: setStoredView, starred, recent, toggleStar, markUsed };
}
