import type { ServerProviderSkill } from "@t3tools/contracts";
import {
  groupSkillsForMenu,
  pickLeadSkills,
  SKILL_MENU_VIEWS,
  type SkillMenuGroup,
} from "@t3tools/client-runtime/skillMenu";
import { ChevronDownIcon } from "lucide-react";
import { memo, useRef, useState } from "react";

import { searchProviderSkills } from "../../providerSkillSearch";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import { ScrollArea } from "../ui/scroll-area";
import { SkillRowContent } from "./SkillRowContent";
import { useSkillMenuPrefs } from "./useSkillMenuPrefs";

interface PanelRow {
  readonly key: string;
  readonly skill: ServerProviderSkill;
}

/**
 * Searchable library of the skills the current agent can start in this project. Picking one
 * hands its name to `onSelect`; the composer decides where it goes. The plus menu shows it.
 * Before typing it leads with starred and recent skills, then lists the rest in the chosen
 * view. Typing turns it into one ranked list.
 */
export const ComposerSkillsPanel = memo(function ComposerSkillsPanel(props: {
  skills: ReadonlyArray<ServerProviderSkill>;
  onSelect: (skillName: string) => void;
}) {
  const prefs = useSkillMenuPrefs();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const searching = query.trim().length > 0;

  const sections: SkillMenuGroup[] = (() => {
    if (searching) {
      const results = searchProviderSkills(props.skills, query);
      return results.length > 0
        ? [
            {
              id: "results",
              label: `${results.length} ${results.length === 1 ? "match" : "matches"}`,
              skills: results,
            },
          ]
        : [];
    }
    const usage = { starred: prefs.starred, recent: prefs.recent };
    const groups = groupSkillsForMenu(props.skills, prefs.view, usage);
    if (prefs.view === "used") return groups;
    const lead = pickLeadSkills(props.skills, prefs.starred, prefs.recent);
    return [
      { id: "starred", label: "Starred", skills: lead.starred },
      { id: "recent", label: "Recent", skills: lead.recent },
      ...groups,
    ].filter((group) => group.skills.length > 0);
  })();

  const rows: PanelRow[] = sections.flatMap((section) =>
    section.skills.map((skill) => ({ key: `${section.id}:${skill.name}`, skill })),
  );
  const indexByKey = new Map(rows.map((row, index) => [row.key, index]));
  const activeRow = rows[Math.min(active, rows.length - 1)];

  const choose = (skill: ServerProviderSkill) => {
    prefs.markUsed(skill.name);
    props.onSelect(skill.name);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = Math.max(0, Math.min(rows.length - 1, active + step));
      setActive(next);
      const key = rows[next]?.key;
      if (key) {
        listRef.current
          ?.querySelector<HTMLElement>(`[data-skill-row="${CSS.escape(key)}"]`)
          ?.scrollIntoView({ block: "nearest" });
      }
    } else if (event.key === "Enter" && activeRow) {
      event.preventDefault();
      choose(activeRow.skill);
    } else if (event.altKey && event.code === "KeyS" && activeRow) {
      event.preventDefault();
      prefs.toggleStar(activeRow.skill.name);
    }
  };

  const viewLabel = SKILL_MENU_VIEWS.find((entry) => entry.id === prefs.view)?.short ?? "";

  return (
    <div onKeyDown={onKeyDown}>
      <div className="p-2">
        <Input
          autoFocus
          value={query}
          placeholder="Search skills"
          aria-label="Search skills"
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
        />
      </div>
      <ScrollArea className="max-h-72">
        {rows.length === 0 ? (
          <p className="px-3 py-4 text-center text-sm text-muted-foreground">No skills found</p>
        ) : (
          <ul ref={listRef} role="listbox" aria-label="Skills" className="flex flex-col pb-1">
            {sections.map((section) => (
              <li key={section.id} role="presentation">
                <div className="flex items-center justify-between px-3 pt-2 pb-1 text-secondary-label text-xs">
                  <span>{section.label}</span>
                  {section.id === "starred" ||
                  section.id === "recent" ||
                  section.id === "results" ? null : (
                    <span>{section.skills.length}</span>
                  )}
                </div>
                <ul role="presentation">
                  {section.skills.map((skill) => {
                    const key = `${section.id}:${skill.name}`;
                    const index = indexByKey.get(key) ?? -1;
                    return (
                      <li key={key} role="presentation">
                        <div
                          role="option"
                          aria-selected={index === active}
                          data-skill-row={key}
                          className={cn(
                            "flex w-full cursor-default items-center px-3 py-1.5 text-left",
                            index === active ? "bg-accent" : "hover:bg-accent/60",
                          )}
                          onMouseMove={() => setActive(index)}
                          onClick={() => choose(skill)}
                        >
                          <SkillRowContent
                            skill={skill}
                            starred={prefs.starred.includes(skill.name)}
                            onToggleStar={() => prefs.toggleStar(skill.name)}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>
      <div
        className={cn(
          "flex items-center justify-between gap-2 border-t px-3 py-1.5 text-secondary-label text-xs",
          searching && "max-sm:hidden",
        )}
      >
        {searching ? (
          <span />
        ) : (
          <Menu>
            <MenuTrigger render={<Button size="compact" variant="ghost-muted" />}>
              {viewLabel}
              <ChevronDownIcon aria-hidden="true" />
            </MenuTrigger>
            <MenuPopup align="start" side="top">
              <MenuRadioGroup
                value={prefs.view}
                onValueChange={(value) => {
                  prefs.setView(value as string);
                  setActive(0);
                }}
              >
                {SKILL_MENU_VIEWS.map((entry) => (
                  <MenuRadioItem key={entry.id} value={entry.id}>
                    {entry.label}
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
            </MenuPopup>
          </Menu>
        )}
        <span className="flex items-center gap-3 whitespace-nowrap max-sm:hidden">
          <span>↑↓ Move</span>
          <span>Enter Start</span>
          <span>Alt S Star</span>
          <span>Esc Close</span>
        </span>
      </div>
    </div>
  );
});
