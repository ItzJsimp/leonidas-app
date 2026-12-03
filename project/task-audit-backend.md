# Task backend audit (2026-12-02)

## Summary

The task backend has two writers that follow different rules. The app writes cards with no lane, no Done when items and no schema check. In the default workspace, the app does not write to the AIOS `tasks/` folder at all. The scripts follow the canon, but the canon contradicts itself on states, lanes, priorities and milestones. Two idle sweeps move cards in different directions. The data shows the result: 141 of 160 Awaiting Review cards are not autonomous, and 478 open cards are 30 or more days old.

This report covers backend, data, rules, skills and automation. A second audit covers the Tasks tab design.

## Method

- Read the canon, the 9 task ADRs, 35 task scripts (8,816 lines), the app task board code and the MCP tools.
- Measured the live store with a read-only Python scan and a Node bench of `aiosCards.ts`.
- Ran read-only checks: `Test-TaskSchema.ps1`, `Audit-Tasks.ps1`, `Archive-CompletedTasks.ps1` (dry run), `Sync-ProjectTaskViews.ps1 -Check`, `Get-NextAutonomousTask.ps1` and `Get-ScheduledTask`.
- Made one live probe: the first `leo_board_task_create` call of this audit. It returned the id `task-034f3cf8-...`, and no file with that id appeared in the AIOS `tasks/` folder.
- Changed no source file, card or canon. The only writes are this report and 24 new cards.

Glossary terms for a later `CONTEXT.md` edit (canon stayed unchanged in this audit):

- **Card:** one Markdown file with task frontmatter. The record of one task.
- **Agent-run record:** a card with `kind: agent_run` that the app makes from a chat request. It is not backlog.
- **Native store:** the app's own card folder under its state folder. It is not part of the AIOS.
- **Lane:** the Delegation Gate result that says who acts on a card.

## Findings

Severity: High means data loss, a hidden card, or a rule that breaks for every engine. Medium means drift or wrong state at scale. Low means cost, noise or future risk. Card ids are the first 8 characters after `task-`.

| ID  | Sev    | Finding                                                                                                         | Evidence                                                                                                                                                                | Root cause                                             | Fix                                                           | Card     |
| --- | ------ | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------- | -------- |
| F0  | High   | Board tool cards go to the native store, not the AIOS `tasks/` folder. Scripts and `TASKS.md` cannot see them.  | `apps/server/src/taskBoard/TaskBoardService.ts:1518-1524`, `:775`. Live probe: id `task-034f3cf8`, no file in `tasks/`.                                                 | `writeRootFor` treats the default workspace as native. | Write kind task cards to `<aios>/tasks/` when an AIOS exists. | df2d10b2 |
| F1  | High   | App and canon give opposite write-path rules.                                                                   | `packages/provider-core/src/server/orchestrationInstructions.ts:26` vs `standards/tasks-standard.md:28`, `:162`, `.agents/skills/task-management/SKILL.md:31`           | Two owners wrote rules with no shared source.          | One rule: board tools when present, scripts as the fallback.  | 034f3cf8 |
| F2  | High   | App and MCP creates skip the schema and the Delegation Gate.                                                    | `apps/server/src/taskBoard/aiosCards.ts:1168-1236`, `packages/contracts/src/orchestratorMcp.ts:910-927`, `workflows/task-pipeline.md:35`                                | The gate exists only in PowerShell.                    | Add Done when input, write a lane, warn below 3 items.        | deb2b168 |
| F3  | High   | The app sets Done while Done when items are open. The script refuses it.                                        | `scripts/Complete-Task.ps1:66-70` vs `aiosCards.ts:1045`. `Test-TaskSchema.ps1` fails 3 live cards.                                                                     | The app patch has no gate check.                       | Refuse Done with open items.                                  | 79fd7efa |
| F4  | High   | The app idle sweep moves cards to Awaiting Review after 6 hours. The script moves them to Dormant after 7 days. | `TaskAutoLog.ts:32`, `:247-272`, `scripts/Archive-CompletedTasks.ps1:404-412`, `tasks-standard.md:73`. 141 of 160 review cards are not autonomous. 102 carry `[idle]`.  | Two sweeps with no shared policy.                      | One idle rule, one limit key, linked cards only.              | 2d18fe2e |
| F5  | High   | `Complete-Task.ps1` deletes all text after an old Resolution heading, including the app activity log.           | `scripts/Complete-Task.ps1:225-226`. One live card has this risk now: `portable-laya-pack-for-every-project-folder.md`.                                                 | The regex runs to the end of the file.                 | Replace only the Resolution section.                          | 79e3dd91 |
| F6  | Medium | 273 cards use Dormant, which the standard does not list. Unknown status values become todo with no warning.     | `tasks-standard.md:50-75`, `aiosCards.ts:300`, `:289`, `scripts/Get-Tasks.ps1:28`                                                                                       | The schema and code grew past the standard.            | Add Dormant to the standard. Flag unknown values.             | fb74bf81 |
| F7  | Medium | The lane for human work is `jake` in canon and `human` in code.                                                 | `decisions/0065-...md:42`, `tasks-standard.md:149` vs `scripts/Test-TaskGate.ps1:173`, `task-schema.json:103`                                                           | The code changed and the canon did not.                | Amend canon to `human`.                                       | b674fa2d |
| F8  | Medium | Priority words differ across canon.                                                                             | `tasks-standard.md:33` says "2-Tier" and lists 4. ADR-0024 says Now, Next, Someday. ADR-0055 says Now, Next, Later.                                                     | Old ADR text has no superseded notes.                  | Amend the standard and mark the ADRs.                         | b674fa2d |
| F9  | Medium | `milestone` has 3 meanings.                                                                                     | `tasks-standard.md:116` (M1 to M4), ADR-0055 decision 3 (retired), `aiosCards.ts:609` and `packages/contracts/src/taskBoard.ts:20` (release version)                    | The field came back with a new meaning.                | Canon: milestone is a release version.                        | b674fa2d |
| F10 | Medium | Script readers hide any card whose name ends in "-index". The archive age uses `last_touched`.                  | `Archive-CompletedTasks.ps1:375`, `:387-388`, `Build-TasksIndex.ps1:59`, `Audit-Tasks.ps1:76`. One card is hidden. 23 Done cards have no completion date.               | A suffix match instead of an exact name.               | Exact-name filter. Use `completed_date` first.                | 18eaaced |
| F11 | Medium | 98 of 154 Retired cards have no `retired_date`. No ADR uses the ADR-0055 reaper.                                | `aiosCards.ts:1037-1068`, `scripts/Detect-Drift.ps1:827`. 0 ADRs declare `retires_tasks`.                                                                               | The app retire path writes no retire fields.           | Write the date and a required reason.                         | 952b2f0b |
| F12 | Medium | The schema lives in a project due to retire. A person edits its project list by hand.                           | `scripts/Test-TaskSchema.ps1:26`, `task-schema.json:149-152`. `New-Project.ps1` does not update it.                                                                     | The schema was never moved to the root.                | Move to `config/`. Build the list from folders.               | 4840d1aa |
| F13 | Medium | Two chats of one user can claim and overwrite one card.                                                         | `TaskBoardService.ts:428-445`. MCP inputs carry no `expectedUpdatedAt`.                                                                                                 | The claim key is a person name.                        | Check live chat links and revisions.                          | a92e3af7 |
| F14 | Medium | Shared code holds Jake-specific names and tenants.                                                              | `aiosCards.ts:644-648` (mob, jake), `:1202` (`owner: leonidas`), `scripts/Export-UniversalAIOS.py:235-236`                                                              | Built for one team first.                              | Read people from `leonidas.team.json`.                        | 158c67ad |
| F15 | Medium | The project scaffold points to a missing file and contradicts ADR-0073.                                         | `aiosProjectScaffold.ts:21` (`memory/operator.md`), `:32` ("Do not add a task folder")                                                                                  | The scaffold text predates ADR-0073.                   | Read the identity file name. Make the view.                   | a7c7b0f7 |
| F16 | Medium | The staging review queue never drains.                                                                          | `tasks/_staged/review-queue.md`: 6,520 lines, 591 open items                                                                                                            | No reader and no expiry.                               | Show it in the app. Expire after 30 days.                     | 0c474da0 |
| F17 | Medium | Five stale limits disagree. Three scripts have no caller. The audit gate fails.                                 | 6 h (`TaskAutoLog.ts:32`), 7 d (`Archive-CompletedTasks.ps1:25`), 21 d (`reconcile-task-pipeline.py`), 30 d (`task-health-sweep.py:69`). `Audit-Tasks.ps1`: 172 issues. | Each script picked its own number.                     | Limit keys in `limits.json`. Archive orphans.                 | 560b5608 |
| F18 | Low    | Task telemetry is not reliable.                                                                                 | `logs/task-telemetry.jsonl`: 96 events, 43 with AI time 0, 28 over 7 days. The app Done path emits none.                                                                | Durations come from transcript guesses.                | Use the server `task.worked` ledger.                          | 2b135b2a |
| F19 | Low    | Project task views drift.                                                                                       | `Sync-ProjectTaskViews.ps1 -Check`: 10 drifted entries. `createCardFile` makes no link.                                                                                 | Only scripts run the view sync.                        | The app updates the link on create and move.                  | d5d2e71f |
| F20 | Low    | The reader worker holds a second untyped copy of the folder walk.                                               | `aiosCardReader.ts:59-206` copies `aiosTaskFolders` from `aiosCards.ts:690`                                                                                             | Worker code inlined as a string.                       | Import one shared module.                                     | 14eca187 |
| F21 | Low    | The cache path makes one realpath call per entry. The cache file is 5 MB.                                       | `aiosCards.ts:853`. Bench: 152-177 ms from cache, 94-111 ms warm rescan.                                                                                                | The real path is not cached.                           | Cache the real path. Debounce saves.                          | a01e0b9b |
| F22 | Low    | Session start reports 15 staging files as broken cards.                                                         | `scripts/task_preflight.py:49` (`rglob`)                                                                                                                                | Recursive glob.                                        | Read top-level cards only.                                    | f2933423 |
| F23 | Low    | Two skills claim "what is next". No AIOS task skill names the board tools.                                      | `AGENTS.md:46`, `.agents/skills/task-completer/SKILL.md:3`                                                                                                              | Routing text drifted after ADR-0065.                   | Split the triggers. Add one board-tool line.                  | ff2690bb |
| F24 | Medium | The card contract lacks typed fields that a database-style Tasks tab needs.                                     | `packages/contracts/src/taskBoard.ts:73-119`. Lane, system, area and private sit inside `labels`.                                                                       | Each new field went into labels.                       | Add typed fields. Let MCP set relations.                      | ee2e9085 |
| F25 | Low    | AIOS scripts count agent-run records as open tasks.                                                             | `TaskAutoLog.ts:150-160`. `rg -l agent_run scripts/` finds nothing.                                                                                                     | The scripts predate ADR-0078.                          | Skip kind `agent_run` in each reader.                         | 299ff755 |
| F26 | Low    | No server code reads the Resume checkpoint. No recurring tasks exist.                                           | `.agents/rules/task-driven-work.md:50`. `rg "Resume:" apps/server/src` finds none. 0 open cards use `due:`.                                                             | Handoff is a text rule only.                           | Store `resume` as a field. Add `repeat:`.                     | cb7e262f |

## Answers to the 10 questions

### 1. Card lifecycle

**Creation.** Writers:

- `scripts/New-Task.ps1` writes `tasks/<slug>.md`, runs the gate (line 273-321) and syncs the view (line 331).
- `createCardFile` (`aiosCards.ts:1168`) writes with `wx`, so it never overwrites a file. It writes no lane and no Done when.
- The app auto-log (`TaskAutoLog.ts:150-170`) makes an agent-run record per typed chat request.
- `extract-tasks.py` and the gate add items to `tasks/_staged/review-queue.md`.

**Claim.** `applyCardPatch` writes `claimed_by`, `thread_id` and `thread_ids` (`aiosCards.ts:1001-1035`). Scripts have no claim.

**Update.** Only `applyCardPatch` edits lines in place and logs to `## Activity`. Scripts use `Set-Content` on the whole file.

**Completion.** The app sets `completed_date` and allows open items (`aiosCards.ts:1045`). `Complete-Task.ps1` requires every item ticked and writes `## Resolution & AI Depth` (line 211-226). The universal template copy writes `## Resolution` (`scripts/universal-template/scripts/Complete-Task.ps1`). The standard asks for a 3-field `## Resolution` (`tasks-standard.md:91-98`). That gives 3 completion formats.

**Archive.** `Archive-CompletedTasks.ps1` runs daily at 2:00 AM. It moves Done cards 14 days past `last_touched`.

**Retire.** The app sets status only. The ADR-0055 reaper needs `retires_tasks` in ADRs, and no ADR has it.

**Readers.** `readAiosTasks` and the worker scan (app), `Get-Tasks.ps1`, `Build-TasksIndex.ps1`, `Audit-Tasks.ps1`, `Get-NextAutonomousTask.ps1`, `task_preflight.py`, `task-health-sweep.py`, `task-triage.py`, `Test-TaskSchema.ps1` and the Command Center server.

**States in use:** Not started 251, In progress 0, Blocked 14, Awaiting Review 160, Dormant 273, Done 64, Retired 154, plus one `Not Started`.

**Fields in use:**

```text
type, id, name or title, status, priority, owner, accountable, scope, lane, autonomous, effort, energy_type, horizon (650 cards), created, last_touched, completed_date, due, milestone, project, project_id, tags, blocked_by, verify, start_files, claimed_by, thread_id, thread_ids, assignee, kind, shared, shared_by, shared_sync, private, area, retired_date, retired_reason, bounces.
```

**Writers that disagree:** see F3 (Done rule), F4 (idle target), F5 (Resolution rewrite) and the 3 completion formats above.

### 2. Agent access

- **Leonidas engines (Claude, Codex, others through MCP):** `leo_board_task_list`, `_get`, `_create` and `_update` (`apps/server/src/mcp/toolkits/orchestrator/tools.ts:186-238`).
- **Create skips:** the gate, the Done when rule, the schema and the duplicate check in `task-cap-check.py` (F2).
- **Update gaps:** it cannot set `blocked_by`, `assignee`, labels or lane, and it sends no revision (F13, F24).
- **Engines outside Leonidas:** scripts (`New-Task.ps1`, `Complete-Task.ps1`). These run the schema and the gate.
- **Direct file edits:** nothing stops them before commit. The pre-commit hook runs `Test-TaskSchema.ps1` on staged cards (`scripts/hooks/pre-commit-emdash:146-148`). The hook catches enum values only, not lanes or claims. `chat-sync` allows inline edits (`.agents/skills/chat-sync/SKILL.md:58`).

### 3. Standards against reality

| Rule                                      | Source                              | Status                                                                                      |
| ----------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------- |
| Single write path in `tasks/`             | `tasks-standard.md:24`              | Not enforced. The app writes to the native store (F0).                                      |
| Script primacy                            | `tasks-standard.md:28`              | Contradicted by the app rule (F1).                                                          |
| Six states                                | `tasks-standard.md:50-75`           | Not true. Seven states are in use (F6).                                                     |
| Awaiting Review only for autonomous cards | `tasks-standard.md:73`              | Not enforced. The sweep breaks it (F4).                                                     |
| 3 to 6 Done when claims                   | `tasks-standard.md:81`              | Text only. 81 open cards have none, 44 are out of range.                                    |
| No Done with open claims                  | Schema hook, `Complete-Task.ps1:66` | Code and hook for scripts. Not in the app (F3).                                             |
| Resolution block on Done                  | `tasks-standard.md:91`              | Script only. 29 Done cards lack it.                                                         |
| 14-day archive                            | `tasks-standard.md:106-107`         | Code, with a wrong date source (F10).                                                       |
| Critical cap of 5                         | `tasks-standard.md:39`              | Not enforced. 11 Critical cards exist.                                                      |
| Lane on every card                        | `tasks-standard.md:142`             | Enforced by script and the daily drift check. All 699 open cards have a lane.               |
| `retired_date` and reason                 | ADR-0055                            | Not enforced (F11).                                                                         |
| Milestone M1 to M4                        | `tasks-standard.md:116`             | Not true. Cards use release versions (F9).                                                  |
| A script makes project views              | ADR-0073                            | Code. It drifts after app writes (F19).                                                     |
| Planning fields only on shared boards     | ADR-0078                            | Enforced by code (`sharedSync.ts` `publicCopy`).                                            |
| Server ledger, presence and sweep         | ADR-0090                            | Enforced by code (`TaskLedger.ts`, `TaskAutoLog.ts`). The sweep breaks the standard (F4).   |
| Harvester for missed captures             | ADR-0048                            | Code (`extract-tasks.py` through `Invoke-MemoryHarvest.ps1`). Its queue never drains (F16). |
| Send-back rate per lane                   | ADR-0065                            | Code (`Test-TaskGate.ps1 -Report`). No job runs it.                                         |
| `Audit-Tasks.ps1` ends PASS               | ADR-0065 gate                       | Not met. 172 issues.                                                                        |

### 4. Freshness

A card goes stale when its `last_touched` stops moving. Detectors today:

- The app sweep (6 hours, moves to review).
- The archive script's Dormant pass (7 days).
- `Build-TasksIndex.ps1` flag (30 days).
- `task-health-sweep.py` (30 days, monthly job).
- `reconcile-task-pipeline.py` (21 days, Hermes cron only).

Counts on 2026-12-02 over 918 top-level cards, of which 699 are open:

- 478 open cards are 30 or more days old. The oldest is 72 days.
- 270 Dormant cards are 30 or more days past `last_touched` (archive dry run).
- 81 open cards have no Done when items. 44 have fewer than 3 or more than 6.
- 39 open cards have no project.
- Exact duplicate titles: 0. Duplicate ids: 0. Near duplicates were not scored in this audit.

### 5. Automation

Scheduled jobs on this PC (`Get-ScheduledTask`, all last results 0):

- `AIOS-Daily-TaskArchive` at 2:00 AM.
- `AIOS-Daily-Drift-Check` at 8:00 AM, which fills missing lanes.
- `AIOS-Memory-Harvest` every hour, which runs `extract-tasks.py`.
- `AIOS-Monthly-Task-Health-Sweep` on the 1st.
- `AIOS-Daily-Briefing` and `AIOS-Nightly-GrillHarvest`.

Hooks: `track-task.py` on `UserPromptSubmit` and `Stop` (`.claude/settings.json:59`, `:165`), and the pre-commit schema check. App services: the auto-log, the ledger, the 5-minute sweep with replay, and the shared-board sync.

Gaps:

- **Capture from chats:** partly covered. The auto-log files each chat request. The harvester feeds a queue that nobody reads (F16).
- **Auto-update from run events:** covered by ADR-0090, but the result is wrong for cards a person holds (F4).
- **Due dates:** the field exists. 0 open cards use it. `reap-expired-tasks.py` would act on dates, but nothing calls it (F17).
- **Recurring tasks:** not found. Search: `rg -i "recur|rrule|repeat" packages/contracts/src/taskBoard.ts apps/server/src/taskBoard`. See F26.
- **Dependencies:** MCP tools can read `blocked_by` but cannot set it. 73 cards use it. Archived targets show as unresolved in preflight output.
- **Handoff notes:** a text rule only (F26).

### 6. New users

- **No AIOS:** `detectAiosCandidates` scans the home folder and 5 child folders for names that contain "aios" (`aiosDetect.ts:23`, `:81-102`). With no match, cards live in the native store. No canon, gate or scripts apply. This works, but the cards stay in the app only.
- **Universal template:** the export ships `tasks/`, `New-Task.ps1`, `Complete-Task.ps1`, `Test-TaskGate.ps1` and a schema with neutral values (`scripts/Export-UniversalAIOS.py:231-254`). App-written cards then break that schema on `owner` and `accountable` (F14).
- **Existing AIOS:** the app reads `tasks/`, `projects/*/tasks/` and nested game repos (`aiosCards.ts:690-720`). Default-workspace creates go to the native store (F0).
- **Jake-specific code:** `aiosCards.ts:644-648`, `:1202`, the hand-kept project list (F12), and `memory/operator.md` in the scaffold (F15).

### 7. New projects and repos

- `scaffoldAiosProject` (`aiosProjectScaffold.ts:232-277`) makes `AGENTS.md`, `project.md`, `spec.md`, `agent-playbook.md` and rule files. It makes no `tasks/` view and adds no schema project slug (F12, F15).
- `Sync-ProjectTaskViews.ps1` makes one relative symlink per card with a matching `project:`, plus a README and `.gitignore`. It runs from `New-Task.ps1`, `Build-TasksIndex.ps1` and `New-Project.ps1`. It needs Windows Developer Mode. Today `-Check` fails with 10 drifted entries (F19).
- **Team boards (ADR-0078):** a card in a project with a GitHub repo is a team card. `publicCopy` sends only planning fields (`sharedSync.ts`). Agent-run and private cards stay local.

### 8. Schema and data model

Compared with a database-style task model:

| Property                         | Backend today                                       | Gap                                    |
| -------------------------------- | --------------------------------------------------- | -------------------------------------- |
| Typed status                     | 7 values, unknown becomes todo                      | Flag invalid values (F6)               |
| Priority                         | 4 values                                            | None                                   |
| Owner                            | `assignee`, `claimedBy`                             | Names from settings (F14)              |
| Dates                            | `created`, `due`, `completedAt`, `updatedAt`        | No start date. No typed `retired_date` |
| Relations                        | `blockedBy` only, read-only through MCP             | No parent, children or related cards   |
| Project                          | `projectSlug`                                       | None                                   |
| Tags                             | `labels` mixes tags, lane, system, area and private | Typed lane, area and privacy           |
| Lane, scope, autonomous, horizon | In files, not in the contract                       | Add to the contract                    |
| Recurrence                       | Not found                                           | Add `repeat:` (F26)                    |
| Estimate                         | `effort` as free text                               | A typed select                         |

All gaps are on card ee2e9085 (F24) and card cb7e262f (F26).

### 9. Performance and scale

Measured on 2026-12-02 with the Node bench of `aiosCards.ts` (1,148 cards, 1,696 cache entries):

| Measure                            | Value      |
| ---------------------------------- | ---------- |
| Cold read                          | 368-379 ms |
| Warm read (stat only)              | 94-111 ms  |
| Read from cache                    | 152-177 ms |
| Cache JSON size                    | 5,026 KB   |
| Python scan of 918 top-level cards | 187 ms     |
| `Get-Tasks.ps1`                    | 3.8 s      |
| `Audit-Tasks.ps1`                  | 2.3 s      |

At 1,000 cards, the cold read is about 330 ms by linear scale. The file watch is not recursive. It covers `projects/` and each task folder, and a 30 s rescan backs it up (`aiosCardReader.ts:18`). The index rebuild was not timed, because `Build-TasksIndex.ps1` writes files. Search: none run, by choice.

Write conflicts: in one server process, the read, check and write run in one synchronous block with an atomic rename (`TaskBoardService.ts:293-306`, `:1777-1838`). Scripts write whole files with `Set-Content` and no check. Two chats of one user can overwrite each other (F13).

### 10. Extras

- The app auto-log files every typed chat request of 12 characters or more as a card (`TaskAutoLog.ts:30`, `:150-170`). Outside the default workspace, these files land in that AIOS `tasks/` folder (F25).
- The 3 live cards with Done and open items make the pre-commit hook fail when a commit includes them. The hourly sync may fail on them. This was not verified.
- `tasks/` holds a stray file: `_designmd-doop-links.patch`.
- 30 open cards have `autonomous: true`. The session-start picker then flags most of them as uncertain because of the preflight noise (F22).
- The repo guard needs a card file in AIOS `tasks/` before an agent can claim a worktree (`scripts/Start-AgentTask.ps1`). An agent that follows the app rule (board tools only) cannot make that file, because of F0. This audit hit that block.

## Skill inventory

| Skill                               | State                   | Note                                                           |
| ----------------------------------- | ----------------------- | -------------------------------------------------------------- |
| task-management                     | Used, stale             | Names scripts only. Says lane `human` while canon says `jake`. |
| task-completer                      | Used, duplicate trigger | Claims "what is next" with next-action (F23).                  |
| next-action                         | Used                    | Not the target of `AGENTS.md:46`.                              |
| wayfinder                           | Used, stale             | Creates cards with `New-Task.ps1` only.                        |
| to-tickets                          | Used                    | "Publish to the tracker" names no board tool.                  |
| chat-sync                           | Stale                   | Allows inline card edits.                                      |
| session-handoff                     | Used                    | Does not write the `Resume:` note to the card.                 |
| daily-briefing, telemetry-analyst   | Used                    | Read telemetry that is not reliable (F18).                     |
| grill-me, grilling, grill-with-docs | Duplicate               | Three skills for one interview job.                            |
| current-action                      | Missing                 | ADR-0065 keeps it as an alias. The folder does not exist.      |

## Fix plan

### Phase 1: stop wrong data (High)

1. df2d10b2: write board cards to the AIOS `tasks/` folder.
2. 79e3dd91: stop `Complete-Task.ps1` from deleting activity.
3. 79fd7efa: refuse Done with open items in the app.
4. 2d18fe2e: one idle policy.
5. 034f3cf8: one write-path rule.
6. deb2b168: check app and MCP creates.

### Phase 2: one vocabulary and one schema (Medium)

1. b674fa2d: align lane, priority and milestone canon.
2. fb74bf81: add Dormant, flag unknown status values.
3. 4840d1aa: move the schema, derive the project list.
4. 952b2f0b: write retire fields.
5. 18eaaced: fix the archive filter and date source.
6. a92e3af7: safe claims between chats.
7. ee2e9085: typed fields for the Tasks tab.
8. 158c67ad and a7c7b0f7: delete Jake-specific code and fix the scaffold.
9. 0c474da0 and 560b5608: drain the queue, one set of limits, archive orphans.

### Phase 3: cost and polish (Low)

1. a01e0b9b and 14eca187: reader cache and worker cleanup.
2. d5d2e71f: view sync from the app.
3. 2b135b2a: telemetry from the ledger.
4. 299ff755, f2933423 and ff2690bb: script and skill hygiene.
5. cb7e262f: Resume field and recurring tasks.

**Inversion:** the most likely failure is a fix to F0 that moves native cards and breaks the Tasks tab. Guard: a dry-run move first, and an id-stable merge in `readLocalCards`.

**Constraint:** canon edits (F1, F6, F7) and code edits (F0, F2, F3) must land in the same release, or the two writers disagree again.

## Performance gate

This audit changed no code, so no before and after numbers apply. The bench numbers in section 9 are the baseline for cards a01e0b9b and 14eca187.
