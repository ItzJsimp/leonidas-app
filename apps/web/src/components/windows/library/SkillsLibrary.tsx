import type { ServerProviderSkill } from "@t3tools/contracts";
import { PlusIcon, SparklesIcon, StarIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useSkillMenuPrefs } from "~/components/chat/useSkillMenuPrefs";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Sheet, SheetPopup } from "~/components/ui/sheet";
import { toastManager } from "~/components/ui/toast";
import { usePlacePrompt } from "~/components/taskBoard/DirectionSection";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { cn } from "~/lib/utils";
import { useEnvironmentProviders, usePrimaryEnvironmentId } from "~/state/environments";
import { useServerConfigs } from "~/state/entities";
import { Starts } from "~/teach/Starts";

import { WindowEmpty, WindowLoading, type WindowTab } from "../../twoState/RailWindow";
import { LibraryHeader } from "./LibraryHeader";
import { NewSkillDialog } from "./NewSkillDialog";
import { JobIcon } from "./JobIcon";
import { SkillPage } from "./SkillPage";
import {
  buildSkillHome,
  firstSentence,
  skillRoot,
  mergeProviderSkills,
  missingReason,
  type JobTile,
} from "./skillHome";
import { useKeptSkillUpdates } from "./keptSkillUpdates";
import { useMissingNeeds, useSkillUpdates } from "./skillQueries";
import { skillRows } from "./skillRows";

const ROW_FOCUS =
  "rounded-lg focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

interface RowText {
  readonly name: string;
  readonly line: string;
}

function SectionTitle({
  title,
  aside,
}: {
  readonly title: string;
  readonly aside?: string | undefined;
}) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      {aside ? <span className="text-xs text-muted-foreground tabular-nums">{aside}</span> : null}
    </div>
  );
}

/** One skill as a line: opens its page on Enter or click. A skill missing a need shows greyed with why. */
function SkillRow(props: {
  readonly skill: ServerProviderSkill;
  readonly text: RowText | undefined;
  readonly missing: ReadonlyArray<string> | undefined;
  readonly starred: boolean;
  readonly update: boolean;
  readonly onOpen: () => void;
  readonly onToggleStar: () => void;
}) {
  const { skill, text, missing } = props;
  const reason = missingReason(missing);
  return (
    <li className="flex items-center gap-1 px-1">
      <button
        type="button"
        onClick={props.onOpen}
        className={cn(
          "flex min-h-11 min-w-0 flex-1 flex-col justify-center px-3 py-2 text-left hover:bg-accent/50 sm:min-h-0",
          ROW_FOCUS,
          reason && "opacity-60",
        )}
      >
        <span className="truncate text-sm font-medium">{text?.name ?? skill.name}</span>
        <span className="line-clamp-1 text-xs text-muted-foreground">{text?.line}</span>
        {reason ? <span className="text-xs text-warning-foreground">{reason}</span> : null}
      </button>
      {props.update ? (
        <span className="shrink-0 rounded-md bg-update-surface px-1.5 py-0.5 text-xs text-update-foreground">
          Update
        </span>
      ) : null}
      <button
        type="button"
        aria-label={props.starred ? `Unstar ${skill.name}` : `Star ${skill.name}`}
        aria-pressed={props.starred}
        onClick={props.onToggleStar}
        className={cn(
          "flex size-8 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground max-sm:size-11",
          ROW_FOCUS,
        )}
      >
        <StarIcon aria-hidden className={cn("size-4", props.starred && "fill-current")} />
      </button>
    </li>
  );
}

const MINE_CARDS = 4;

/** A skill as a card: job tile, name, first sentence, and what it still needs. */
function SkillCard(props: {
  readonly skill: ServerProviderSkill;
  readonly line: string;
  readonly reason: string | null;
  readonly onOpen: () => void;
}) {
  const { skill } = props;
  return (
    <button
      type="button"
      onClick={props.onOpen}
      className={cn(
        "flex h-full min-h-36 w-full flex-col gap-2 border border-border bg-card p-4 text-left hover:bg-accent/50",
        ROW_FOCUS,
        "rounded-xl",
        props.reason && "opacity-60",
      )}
    >
      <JobIcon job={skill.job} />
      <span className="truncate text-sm font-semibold">
        {skill.displayName?.trim() || skill.name}
      </span>
      <span className="line-clamp-2 text-xs text-muted-foreground">{props.line}</span>
      {props.reason ? (
        <span className="mt-auto truncate pt-1 text-xs text-muted-foreground">{props.reason}</span>
      ) : null}
    </button>
  );
}

function JobTileButton({ tile, onOpen }: { readonly tile: JobTile; readonly onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex min-h-11 w-full items-center gap-3 border border-border bg-card p-3 text-left hover:bg-accent/50",
        ROW_FOCUS,
        "rounded-xl",
      )}
    >
      <JobIcon job={tile.id} />
      <span className="flex min-w-0 flex-col">
        <span className="flex items-baseline gap-2 text-sm font-medium">
          {tile.label}
          <span className="text-xs text-muted-foreground tabular-nums">{tile.skills.length}</span>
        </span>
        <span className="truncate text-xs text-muted-foreground">{tile.names.join(", ")}</span>
      </span>
    </button>
  );
}

/** The Library home: what you made, starred and recent skills, and skills grouped by job. */
export function SkillsLibrary(props: {
  readonly tabs: readonly WindowTab[];
  readonly onSelectTab: (id: string) => void;
}) {
  const environmentId = usePrimaryEnvironmentId();
  const config = useServerConfigs().get(environmentId as never);
  const providers = useEnvironmentProviders().get(environmentId as never);
  const { active } = useActiveAiosWorkspace();
  const prefs = useSkillMenuPrefs();
  const { place, notice } = usePlacePrompt();
  useEffect(() => {
    if (notice) toastManager.add({ type: "info", title: notice });
  }, [notice]);
  const [query, setQuery] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [open, setOpen] = useState<{ name: string; page: boolean } | null>(null);
  const [creating, setCreating] = useState(false);
  const homeRef = useRef<HTMLDivElement>(null);
  const scrollTop = useRef(0);

  const skills = mergeProviderSkills(providers ?? []);
  const lead = skills[0];
  const missing = useMissingNeeds(
    environmentId ?? null,
    lead ? skillRoot(lead, active?.root ?? null) : null,
  );
  const { updates } = useSkillUpdates(
    environmentId ?? null,
    lead ? skillRoot(lead, active?.root ?? null) : null,
  );
  const { kept } = useKeptSkillUpdates();
  const hasUpdate = (name: string) => updates[name] !== undefined && kept[name] !== updates[name];
  const updateCount = skills.filter((skill) => hasUpdate(skill.name)).length;
  const home = buildSkillHome(skills, prefs, missing);
  const text = new Map(skillRows(skills, "").map((row) => [row.key, row]));
  const byName = new Map(
    home.jobs.flatMap((job) => job.skills).map((skill) => [skill.name, skill]),
  );

  if (config === undefined) return <WindowLoading label="Reading your skills" />;
  if (home.total === 0) {
    return (
      <div className="grid gap-4">
        <WindowEmpty
          icon={SparklesIcon}
          title="No skills found yet"
          line="Skills are saved instructions Leonidas can follow. They show here once an agent is connected and your AIOS folder has some."
          action={{ label: "Connect an agent", to: "/settings/providers" }}
        />
        <Starts page="skills" className="pb-16" />
      </div>
    );
  }

  const trimmed = query.trim();
  const job =
    jobId === "mine"
      ? { label: "Made by you", skills: home.mine }
      : jobId === "setup"
        ? {
            label: "Needs setup",
            skills: home.needsSetup,
          }
        : home.jobs.find((tile) => tile.id === jobId);
  const filtered: ReadonlyArray<ServerProviderSkill> | null =
    trimmed !== ""
      ? skillRows(skills, trimmed).flatMap((row) => byName.get(row.key) ?? [])
      : (job?.skills ?? null);
  const selected = open ? byName.get(open.name) : undefined;

  const scroller = () => homeRef.current?.closest<HTMLElement>("[role=tabpanel]");
  const openSkill = (name: string) => setOpen({ name, page: false });
  const closeSkill = () => {
    const restore = open?.page === true;
    setOpen(null);
    // The full page replaces the home, so put the home back where the user left it.
    if (restore) requestAnimationFrame(() => scroller()?.scrollTo({ top: scrollTop.current }));
  };
  const expand = () => {
    scrollTop.current = scroller()?.scrollTop ?? 0;
    setOpen((current) => (current ? { ...current, page: true } : current));
  };
  const use = (skill: ServerProviderSkill) => {
    prefs.markUsed(skill.name);
    setOpen(null);
    void place(`$${skill.name} `);
  };

  const row = (skill: ServerProviderSkill) => (
    <SkillRow
      key={skill.name}
      skill={skill}
      text={text.get(skill.name)}
      missing={missing[skill.name]}
      starred={prefs.starred.includes(skill.name)}
      update={hasUpdate(skill.name)}
      onOpen={() => openSkill(skill.name)}
      onToggleStar={() => prefs.toggleStar(skill.name)}
    />
  );
  const list = (items: ReadonlyArray<ServerProviderSkill>) => (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card py-1">
      {items.map(row)}
    </ul>
  );

  const counts =
    updateCount > 0 || home.needsSetup.length > 0 ? (
      <span className="flex flex-wrap items-center gap-x-4">
        {home.needsSetup.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setJobId("setup");
            }}
            className={cn(
              "text-warning-foreground underline underline-offset-4 pointer-coarse:min-h-11",
              ROW_FOCUS,
            )}
          >
            {home.needsSetup.length} {home.needsSetup.length === 1 ? "needs" : "need"} setup
          </button>
        ) : null}
        {updateCount > 0 ? (
          <span>
            {updateCount} {updateCount === 1 ? "update" : "updates"}
          </span>
        ) : null}
      </span>
    ) : null;

  const page = open?.page === true && selected !== undefined;
  return (
    <>
      {page ? (
        <div className="-m-4 flex h-[calc(100%+2rem)] min-h-0 flex-col">
          <SkillPage
            skill={selected}
            mode="page"
            starred={prefs.starred.includes(selected.name)}
            missing={missing[selected.name]}
            onToggleStar={() => prefs.toggleStar(selected.name)}
            onUse={() => use(selected)}
            onClose={closeSkill}
          />
        </div>
      ) : null}
      <div ref={homeRef} hidden={page} className="flex flex-col gap-6">
        <LibraryHeader
          tabs={props.tabs}
          active="skills"
          onSelect={props.onSelectTab}
          counts={counts}
          search={
            <div className="flex items-center gap-2 max-sm:w-full">
              <Input
                type="search"
                value={query}
                className="sm:w-72"
                placeholder="Search skills"
                aria-label="Search skills"
                onChange={(event) => setQuery(event.target.value)}
              />
              {environmentId ? (
                <Button className="shrink-0 max-sm:h-11" onClick={() => setCreating(true)}>
                  <PlusIcon aria-hidden />
                  New skill
                </Button>
              ) : null}
            </div>
          }
        />

        {filtered !== null ? (
          <section aria-label="Skills">
            <SectionTitle
              title={
                trimmed !== "" ? `${filtered.length} of ${home.total} skills` : (job?.label ?? "")
              }
              aside={trimmed === "" ? `${filtered.length}` : undefined}
            />
            {filtered.length === 0 ? (
              <p role="status" className="px-1 py-6 text-center text-sm text-muted-foreground">
                No skill matches &ldquo;{trimmed}&rdquo;. Try other words.
              </p>
            ) : (
              list(filtered)
            )}
            {trimmed === "" ? (
              <button
                type="button"
                onClick={() => setJobId(null)}
                className={cn("mt-3 min-h-11 px-2 text-sm underline underline-offset-4", ROW_FOCUS)}
              >
                All jobs
              </button>
            ) : null}
          </section>
        ) : (
          <>
            {home.mine.length > 0 ? (
              <section aria-label="Made by you">
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <h2 className="text-sm font-semibold">Made by you</h2>
                  {home.mine.length > MINE_CARDS ? (
                    <button
                      type="button"
                      onClick={() => setJobId("mine")}
                      className={cn(
                        "min-h-8 px-1 text-xs text-muted-foreground hover:text-foreground max-sm:min-h-11",
                        ROW_FOCUS,
                      )}
                    >
                      See all {home.mine.length}
                    </button>
                  ) : null}
                </div>
                <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto scrollbar-none px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 md:grid-cols-4">
                  {home.mine.slice(0, MINE_CARDS).map((skill) => (
                    <li key={skill.name} className="w-64 shrink-0 snap-start sm:w-auto">
                      <SkillCard
                        skill={skill}
                        line={firstSentence(skill.shortDescription ?? skill.description)}
                        reason={missingReason(missing[skill.name])}
                        onOpen={() => openSkill(skill.name)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {home.starred.length > 0 || home.recent.length > 0 ? (
              <div className="grid gap-6 lg:grid-cols-2">
                {home.starred.length > 0 ? (
                  <section aria-label="Starred">
                    <SectionTitle title="Starred" aside={`${home.starred.length}`} />
                    {list(home.starred)}
                  </section>
                ) : null}
                {home.recent.length > 0 ? (
                  <section aria-label="Recently used">
                    <SectionTitle title="Recently used" />
                    {list(home.recent)}
                  </section>
                ) : null}
              </div>
            ) : null}
            <section aria-label="Browse by job">
              <SectionTitle title="Browse by job" aside={`All ${home.total}`} />
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {home.jobs.map((tile) => (
                  <li key={tile.id}>
                    <JobTileButton tile={tile} onOpen={() => setJobId(tile.id)} />
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
      <Sheet
        open={open?.page === false && selected !== undefined}
        onOpenChange={(next) => !next && closeSkill()}
      >
        <SheetPopup
          side="right"
          showCloseButton={false}
          aria-label={selected?.name ?? "Skill"}
          className="w-[680px] max-w-[calc(100%-3rem)] max-sm:w-full max-sm:max-w-none"
        >
          {selected ? (
            <SkillPage
              skill={selected}
              mode="peek"
              starred={prefs.starred.includes(selected.name)}
              missing={missing[selected.name]}
              onToggleStar={() => prefs.toggleStar(selected.name)}
              onUse={() => use(selected)}
              onExpand={expand}
              onClose={closeSkill}
            />
          ) : null}
        </SheetPopup>
      </Sheet>
      {environmentId ? (
        <NewSkillDialog
          open={creating}
          environmentId={environmentId}
          projectRoot={active?.root ?? null}
          onOpenChange={setCreating}
        />
      ) : null}
    </>
  );
}
