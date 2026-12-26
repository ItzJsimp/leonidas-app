# Leonidas app

Canonical engineering domain vocabulary for Leonidas. User-facing interface labels live separately in [docs/user/glossary.md](./docs/user/glossary.md).

## Language

### Workspace and conversation

**Environment**:
One running server and the machine, credentials, workspace access, and state it owns.

**Client**:
A web, desktop, or mobile UI connected to an environment. The desktop app can also host a server.

**Project**:
An environment-local workspace record rooted at a directory.

**Workspace root**:
The project's base filesystem directory on the environment.

**Worktree**:
A separate Git checkout a thread can use instead of the project's main checkout.

**Thread**:
The durable conversation and work history for a project. It survives provider process exits.
_Avoid_: chat (in contracts and server code)

**Thread search**:
Finding threads by a word the user remembers, from the command palette or the sidebar. Each result shows the word highlighted in up to 3 snippets, newest first. A click opens the thread with the word highlighted. The match rule: every word must appear, and each word matches at the start of a word.
_Avoid_: chat search, content search

**Thread find**:
The find bar inside one open thread (Ctrl+F). It highlights every use of the word and steps through them. Thread search opens it already filled with the word.
_Avoid_: in-chat search, page find

**Archive**:
The shelf in the sidebar that holds settled threads. Search covers it. The older `archivedAt` state is merged into the shelf and is not a separate place.
_Avoid_: archived thread, hidden thread

**Project chat**:
The one default thread for a project. The user talks to it for anything in that project. It answers quick asks in place, turns real work into tasks, and hands that work to helper threads or on-duty agents. Each turn it reads recent messages, open tasks and the project memory, never its full history.
_Avoid_: lead, stream, main chat, home chat

**Turn**:
One user-to-agent cycle. Provider work can end before checkpoint and diff work settles.

**Activity**:
A non-message timeline item, such as a tool action, approval, or failure.

**T3 home**:
The base data directory. Runtime state normally lives under its `userdata` directory.

### Teaching

**ChatGPT dabbler**:
The reference reader for every teaching surface. They have typed questions into ChatGPT, know no AI terms, and fear they will break something. Write for them in plain words and short sentences.

**Guide**:
One record per feature in `apps/web/src/teach/guides.ts`: id, page, name, line, optional picture, 1 to 3 pro moves, optional help questions. The hover card, tour, Help and update spotlight all read it, so nobody writes the same text twice.

**Hover card**:
The short guide line shows first on a tab, a sidebar heading or a named feature. The full card grows 1 second later, by hover or by keyboard focus. A small button keeps the plain short tooltip.

**Word help**:
Marks hard words in an AI reply and explains each one in a card, at the reader level the user picks: New, Learning or Pro.

**Word entry**:
One hard word in the shipped list: the term, its other forms, the lowest reader level that needs it, a plain meaning and one example.

### Orchestration

**Command**:
A request to change domain state. Accepting it does not mean its side effects have finished.

**Event**:
A persisted fact produced by a command.

**Orchestrator**:
The service that serializes commands and decides their events from current state, without I/O.

**Projection / read model**:
A persisted view of current state, committed in the same transaction as the events that change it.

**Command receipt**:
A durable record of a command's result, used to make retries idempotent.

**Outbox effect**:
Side-effect intent committed with the events, such as starting a provider turn or capturing a checkpoint.

**Effect worker**:
The worker that runs outbox effects after commit and feeds their results back as commands.

**RPC policy**:
The scope and metrics category declared on each WebSocket RPC definition.

### Providers and checkpoints

**Provider**:
The agent runtime Leonidas controls, such as Codex or Claude Code.

**Driver**:
The integration for a provider kind.

**Provider instance**:
One configured provider, with its own settings and lifecycle. Multiple instances can use the same driver.

**Adapter**:
The boundary translating a provider's native protocol into Leonidas operations and events.

**Session**:
The provider runtime attached to a thread. A session can be stopped and resumed without deleting the thread. A handoff ends one session and starts the next in the same thread. Users see each one as "Session N of M".

**Runtime mode**:
The thread's permission policy.

**Interaction mode**:
How the agent approaches the task, such as planning. Separate from permission policy.

**Checkpoint**:
A saved workspace state used for diffs and restore, stored as a hidden Git ref.

**Checkpoint baseline**:
The workspace state captured before the work being compared.

**Turn diff**:
The workspace changes attributed to one turn.

### Pull requests

**Pull request link**:
A persisted thread association identified by host, repository, and number. Links can cross projects within an environment and carry a server-maintained snapshot.

**Pull request sync**:
The worker that refreshes each distinct linked review once per cadence and discovers native stack layers. Explicit refreshes and failed stack reads trigger another read.

**Current pull request**:
The link used by single-review controls and older clients. Open work takes precedence; a completed single chain points at its top layer. Unrelated terminal links use the latest update.

### Composer and context

**Model traits**:
The resolved option set for one model on one provider, including effort, speed, prompt-driven ultrathink, and explicit dispatch options.

**Composer session**:
The live input state for one active chat or draft, including its draft text, selected model, attachments, and send state.

**Context record**:
The typed payload behind a composer chip, keyed by `contextId`. It never holds raw attachment bytes.

**Context reference**:
One occurrence of a record in message text using a `t3-context://v1/` link. Several references can share one record.

**Attachment binding**:
The link from an image or file record to its server-owned attachment. Its attachment ID can change without changing `contextId`.

**Attachment inventory**:
The ordered image records shown as thumbnails above the prose, including images with no inline references.

**Composer tray**:
The one rounded card joined to the top of the composer. It holds a header line of chips, up to three rows (notices and activity), and an overflow row, while an approval or question fills the tray alone.
_Avoid_: notice card, banner stack, drawer, shoulder tabs

**Notice**:
A row in the composer tray that may need action, such as a usage warning or a failed clone. A notice can be dismissed.
_Avoid_: pill, banner, toast

**Info row**:
An information-only notice in the composer tray that needs no action now, such as an expired cache or a branch change. Info rows fold into one summary chip.
_Avoid_: note (collides with Scribe notes and saved item notes), quiet notice, info banner

### Prompt cache and context recovery

**Expired thread**:
A thread whose provider prompt cache has expired, so the next message pays full price to reread context. A thread with no reported cache lifetime is never expired.
_Avoid_: stale thread, cold thread, dead chat

**Cache filter**:
A sidebar choice of `All`, `Cached`, or `Expired` that hides threads by whether their prompt cache has expired. It removes rows, whereas a sort only reorders them.
_Avoid_: stale filter, cache sort

**Keep-warm**:
A per-thread switch that sends cheap pings for a fixed time so the prompt cache does not expire.
_Avoid_: keep-alive, cache refresh

**Digest**:
A saved rolling summary of a thread, updated in the background at no provider quota cost. Writes the handoff brief when the outgoing agent cannot (cold cache or no quota).
_Avoid_: compact summary

**Light copy**:
A forked child thread seeded with the parent's digest and newest messages instead of the full provider session history.
_Avoid_: full fork

**Handoff**:
The one context action: end the thread's current session and start a new session in the same thread, seeded with a handoff brief. The same path carries context when the user switches provider or model.
_Avoid_: compact, new chat, resume from digest

**Handoff brief**:
The small plain-text summary the outgoing agent writes for the next session: goal, settled decisions, current state, next steps, files and open questions. Always loaded by the next session.
_Avoid_: digest, resume prompt, summary

**Deep notes**:
Longer notes written with the handoff brief: decisions with their reasons, dead ends and open doubts. The next session loads them only on request.
_Avoid_: long brief, full brief

**Early save**:
Writing the handoff brief and deep notes while an idle thread's prompt cache is still warm, so a later handoff never sends a turn to a cold session.
_Avoid_: idle handoff, pre-handoff

**Compaction**:
A provider's own in-place compression of a session's history. In Leonidas it is only an engine backstop: users hand off instead.
_Avoid_: light copy, handoff

**Project memory**:
A small per-project file of durable facts and preferences. The project chat and every thread in the project read it at turn start. It never lives in the project's repository.
_Avoid_: context, notes, brief

### Sidebar and thread views

**Last message from you**:
The canonical sidebar sort and activity timestamp: the latest user message time, falling back to `updatedAt` then `createdAt` when a thread has no user messages.
_Avoid_: updated at, modified time, last activity

**Status lane**:
One group in the sidebar Status view: `Needs attention` (approval, input, failed, limit, or woke from snooze), `Working`, `Finished` (done and not yet seen), or `Earlier` (seen).
_Avoid_: bucket, Running, Needs you (reserved for Tasks), Ready to review, Recent

**Working shelf**:
The collapsible sidebar section that holds working chats at the bottom of the active list across views when enabled. (Settings UI currently labels this "Working section".)
_Avoid_: in-progress list

**Group by / Sort by**:
Group by splits the list into headed groups (`None`, `Date`, `Status`, `Project`, `Account`). Sort by orders chats inside a group or flat list (`Last message from you`, `Created`, `Manual`), where `Manual` is a sort order without groups.
_Avoid_: view mode, classic

### Tasks and requests

**Task**:
One work item on the task board, regardless of whether it comes from an AIOS markdown card, the native board store, or a GitHub issue.

**Card**:
An AIOS markdown task file (`tasks/<slug>.md`) with YAML frontmatter and a `## Done when` checklist.
_Avoid_: ticket

**Request**:
A task waiting on a human answer (`approval`, `question`, `review`, or `manual`). Clearing the answer resolves the request without closing the task unless specified.

**Needs you**:
The Tasks page tab and feed priority for open `Request` tasks waiting on a human decision or step. Distinct from the sidebar `Needs attention` status lane.

**Gate**:
A single checkable item in a task's `## Done when` checklist that gates completion.
_Avoid_: sub-task (unless backed by a child card)

**Verify**:
A runnable command or check attached to a task card to prove its outcome.

**Lane**:
The delegation executor lane assigned to a card (`hermes`, `leonidas`, `grill`, `draft`, or `human`). Distinct from sidebar `Status lane`.

**Retired task**:
A task closed as no longer wanted (`retired`) rather than deleted from disk, preserving history and links.
_Avoid_: deleted task

**Stopping point**:
The short "where work stopped and what comes next" section on a task. The agent writes it. When the agent did not, it is filled from the thread's digest when the thread goes idle.
_Avoid_: handoff (a transfer prompt), digest (a thread summary), status

**Live plan**:
The thread's current step plan. It holds the agent's latest to-do steps, in their current state only, with no revision history. When the thread links to a card, the card's gates show on top, with the steps nested under them. The first open gate is the current step. The agent starts each to-do line with "Gate N:", and a line with no prefix goes under the first open gate.
_Avoid_: checklist, steps, progress

**Proof close**:
A task closes with no human look when every gate is ticked with evidence, its verify check passes, and its code is on the main branch.
_Avoid_: auto-done, auto-approve

**Daily review**:
The once-a-day batch of tasks that need human eyes (no full proof, risky, or disputed), plus a short digest of what closed by proof.
_Avoid_: review queue, inbox

**Now view**:
The one screen across all projects that shows what waits on the user, what runs, and the top-ranked tasks for the user's time and energy. The project chat and the Tasks tab use the same ranking.
_Avoid_: dashboard, today view, focus view

### Subagents and workflows

**Subagent**:
An orchestration-tracked child execution record attached to a parent thread (`OrchestrationV2Subagent`). Presented in user-facing UI as a "helper".
_Avoid_: worker (ambiguous with effect worker)

**Child thread**:
A separate persisted thread linked to a parent thread by lineage (`subagent` or `fork`).

**Workflow**:
A server-owned delegated multi-step execution tracked on a subagent run (`orchestration.v2.workflow.stop`).
_Avoid_: composer flow

**Composer flow**:
A client-side multi-step UI action sequence in the composer (such as queuing, forking, or handoff preparation), distinct from server `Workflow`.

**Pending background work**:
In-flight background commands or subagents that will report back into a thread's next turn.

**Spawn trigger**:
One of 5 cases where an agent starts a subagent without a user request: wide search or reading, independent slices, a read-only second opinion, long runs, planned execution. The rule text is in `orchestrationInstructions.ts`.

**Planned execution**:
The spawn trigger where the parent plans and scopes the work, a cheap subagent executes it, and the parent runs the card's checks, then reads the diff, before it reports done.

**Cheap tier**:
Models with an output price under $5 per million tokens at low or medium effort. A subagent uses the cheapest model that fits its spawn trigger.

**Model ranking**:
The ordering of ready models by cost and fit for a spawn trigger. Agents read it from `leo_rank_models`. The user bans or pins models in Settings or in the AIOS `model-tiers.json`.

**Pareto line**:
The model and effort pairs where no other pair scores higher for the same or lower cost.
_Avoid_: best value, sweet spot

**Model auto-pick**:
A model picker choice that sets the model and effort for a new chat from its first prompt and the Pareto line.
_Avoid_: Auto-pick (that picks skills), smart model, auto model, router

**Drift alert**:
A notice that a chat has outgrown its model and effort. It offers a fresh chat on a stronger pick, with a handoff.
_Avoid_: escalation, model switch

**Start load**:
The input tokens a chat holds before the agent's first reply: system prompt, instruction files, tool lists and hooks.
_Avoid_: harness overhead, system prompt size

**Quality loop**:
A loop inside one run: the builder agent finishes, checks and a cheap critic score the work against a checklist, and the builder fixes the top findings without a human.
_Avoid_: review loop (Reviewer is a board stage), self-review, QA pass

### Agents & board

**Agent**:
A named definition with a model, tools, skills and limits. A chat can call it, and a Duty can run it in the background.
_Avoid_: subagent (in UI text), worker, bot

**Duty**:
The standing job of an agent: which cards it takes, when it wakes and its autonomy level.
_Avoid_: lane, job, cron, shift

**On duty**:
The state of an agent whose Duty is switched on. It takes cards in the background while Leonidas runs, also with the window closed.
_Avoid_: always-on, active, enabled

**Assignee**:
The one agent or person named on a card as its owner. An on-duty agent also takes unassigned cards that match its Duty.
_Avoid_: owner, claimer

**Autonomy level**:
Stop at review or Full finish. Set per agent; a card can force Stop at review.
_Avoid_: autopilot, trust mode, permission mode

**Reviewer**:
An agent whose Duty owns the Review stage. It checks one card's work before the card lands.
_Avoid_: checker, verifier, QA

**Steward**:
The 24/7 board supervisor. Free script checks find duplicates, card loops, stuck runs and bad routing; an agent wakes only for a judgment call.
_Avoid_: reviewer, dispatcher, lead, board keeper

**Stage**:
One board column that a Duty can own, such as To do, Review or Land. A card moves stage to stage.
_Avoid_: lane, step, phase

### Automations and saved items

**Scheduled task**:
A per-project recurring or webhook-triggered schedule that launches a thread on an interval, cron expression, or HTTP hook.

**Automation**:
An entry in the app or AIOS automation register (such as a watcher, digest generator, daemon, git hook, or OS scheduled task).

**Saved item**:
A reusable `prompt` or `note` stored in the saved items library that can be launched into a thread, scheduled, or promoted to a board task.
_Avoid_: snippet, Scribe notes

### Images

**Image source**:
A generation backend configured for the Images tab (local ComfyUI or a cloud provider such as OpenRouter).

**Spend cap**:
A daily, weekly, or monthly USD limit enforced by `ImageService` before paid cloud generation runs (default $5/month).

**Image approval**:
The user setting (`approval.required` and `approval.seen` in `images/approval.json`) controlling whether agents ask before generating images (default on, once per chat, can be toggled in Settings or on first prompt). A model install always asks.

### Scribe dictation

**Dictation preview**:
Muted inline streaming text shown inside the chat composer at the caret during an active Scribe take before final polish commits editable text into the draft.
_Avoid_: ghost text, live transcript, interim preview

**Composer capture**:
The short-lived focus lease held by Leonidas Chat when the chat route is in focus and no other editable control owns the cursor, claiming a Scribe dictation take so it streams into the composer and suppresses OS paste.
_Avoid_: focus lock, dictation hijack

**Surface**:
One pane in a thread's right panel, such as a browser, a diff, a terminal or a file. You add a Surface from the plus button.
_Avoid_: tab, panel

**Browser**:
The Surface that shows a web page in real Chromium, with an address bar and tabs. It exists to preview your app and to pick elements for chat. It does not replace your daily browser.
_Avoid_: preview, web view

**Clean session**:
A browser session with no saved logins or cookies, deleted when you close the app. Agents use it for first-run tests. The app calls it Incognito.
_Avoid_: private mode

### Settings

**Setting**:
A user choice that persists. A choice earns a setting only when it is a real personal preference with no single best answer for most users. All other behavior ships as one hardcoded best value.
_Avoid_: option, preference (as synonyms for Setting)

**Advanced setting**:
A setting for rare tuning. It stays hidden until the user turns on the one app-wide "Show advanced settings" switch.

### Releases and local builds

**Local build**:
A version of the app made on the owner's computer and run in the installed app: `main` plus every approved change that has not landed.
_Avoid_: hot apply, live build, dev build

**Approved change**:
A change the owner accepted after the agent showed it. It joins the local build at once and has not reached `main` yet.

**Test period**:
The 2 hours of clock time between approval and landing. A removed change never lands.

**Landing**:
The moment a change joins `main`, after its checks pass.
_Avoid_: ship, release (as synonyms for Landing)

**Team release**:
A version published to all users at 8 AM or 8 PM, made from the newest passing commit on `main`.

**Safe point**:
A moment between two commands when an agent can stop and later continue with no lost work.
