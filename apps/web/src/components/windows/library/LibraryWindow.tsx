import { PackageIcon } from "lucide-react";
import { ReplyStyleSettingsRow } from "~/components/settings/ReplyStyleSettingsRow";
import { SettingsScopeProvider } from "~/components/settings/SettingsScopeContext";
import { RailWindow, WindowEmpty, type WindowTab } from "~/components/twoState/RailWindow";
import { usePrimaryEnvironmentId } from "~/state/environments";

import { LibraryHeader } from "./LibraryHeader";
import { SkillsLibrary } from "./SkillsLibrary";
import { ProjectSkills } from "./ProjectSkills";
import { packRows } from "./skillRows";

const TABS: readonly WindowTab[] = [
  { id: "skills", label: "Library" },
  { id: "project", label: "This project" },
  { id: "reply-styles", label: "Reply styles" },
  { id: "packs", label: "Packs" },
];

const ignoreScopeChange = () => {};

/** Library: what Leonidas can use. Each tab reuses the view the app already has for it. */
export function LibraryWindow() {
  return (
    <RailWindow title="Skills" tabs={TABS} bare>
      {(tab, select) => {
        const header = (
          <div className="mb-6">
            <LibraryHeader tabs={TABS} active={tab} onSelect={select} />
          </div>
        );
        switch (tab) {
          case "project":
            return (
              <>
                {header}
                <ProjectSkills />
              </>
            );
          case "reply-styles":
            return (
              <>
                {header}
                <ReplyStyles />
              </>
            );
          case "packs":
            return (
              <>
                {header}
                <Packs />
              </>
            );
          default:
            return <SkillsLibrary tabs={TABS} onSelectTab={select} />;
        }
      }}
    </RailWindow>
  );
}

/** The reply style picker reads its computer from the settings scope, so pin that to this computer. */
function ReplyStyles() {
  const environmentId = usePrimaryEnvironmentId();
  const search = { machine: environmentId ?? undefined };
  return (
    <SettingsScopeProvider search={search} onChange={ignoreScopeChange}>
      <div className="rounded-xl border border-border bg-card px-4">
        <ReplyStyleSettingsRow />
      </div>
    </SettingsScopeProvider>
  );
}

function Packs() {
  const packs = packRows();
  if (packs.length === 0) {
    return (
      <WindowEmpty
        icon={PackageIcon}
        title="No packs yet"
        line="Bundles of skills you can add show here."
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        The skill bundles the welcome steps offer, one for each goal.
      </p>
      <ul className="flex flex-col gap-3">
        {packs.map((pack) => (
          <li key={pack.id} className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-sm font-semibold">{pack.label}</h2>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {pack.skills.length} {pack.skills.length === 1 ? "skill" : "skills"}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">{pack.hint}</p>
            <ul className="mt-2 flex flex-col gap-1.5">
              {pack.skills.map((skill) => (
                <li key={skill.name} className="flex flex-col">
                  <span className="text-sm">{skill.name}</span>
                  <span className="line-clamp-2 text-xs text-muted-foreground">{skill.line}</span>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
