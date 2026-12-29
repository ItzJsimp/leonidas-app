# Leonidas app

The words of the Leonidas project and what each one means here. For the words that users see in the app, read [docs/user/glossary.md](./docs/user/glossary.md).

## Language

### Workspace and chats

**Environment**:
One running Leonidas server, with the computer, sign-ins, projects and data it owns.

**Project**:
A folder on one environment that you work on with agents. Its base folder is the workspace root.

**Worktree**:
A separate copy of the project's files on its own Git branch, so a chat does not change the main folder.

**Thread**:
The code name for a chat: one conversation with an agent, with its messages and work. Say "chat" to people and "thread" in code.

**Project chat**:
The one main chat of a project, which answers quick questions and gives larger work to helpers. It is off by default.
_Avoid_: main chat, lead

**Session**:
One stretch of a chat between handoffs. A chat can hold several sessions.

**Turn**:
One message from the user and all the work the agent does to answer it.

**Run status**:
Where one run of a turn stands. Code asks 4 questions about it, all in `packages/contracts/src/runStatus.ts`. Open: not ended, a queued message counts. Started: open and out of the queue, so the next message waits. Replying: the provider works on the reply now. Ended: over, for any reason. A `waiting` run is started but not replying: its reply is over and follow-up work drains.
_Avoid_: active, live, terminal

**What's next**:
The section after TL;DR in a reply's card: the one next event in the chat and who does it, or that nothing is left.
_Avoid_: Next line, next steps, next actions

**Thread search**:
The search across all chats, from the command palette or the sidebar.
_Avoid_: thread find

**Thread find**:
The Ctrl+F bar that finds words inside one open chat.
_Avoid_: thread search

**T3 home**:
The folder that holds the app's data, `~/.t3` by default. The name comes from T3 Code, the project that Leonidas is built on.

**Device setting**:
A choice that belongs to one app or browser, such as chat width. Each one has an entry in `settingDefinitions.ts`, which gives its row, its reset and whether a settings file carries it. A computer setting lives on the server, and every device that connects shares it.
_Avoid_: client setting, local preference

### Sidebar

**Archive**:
The sidebar shelf for chats that are done. The code calls these threads settled, and thread search still finds them.

**Working shelf**:
The collapsible sidebar section that holds chats where an agent works now. Settings call it "Working section".

**Status group**:
One group in the sidebar when chats are grouped by status: Needs attention, Working, Finished or Earlier.
_Avoid_: lane, needs you (that is for requests)

### Composer

**Composer**:
The box where you type a message to an agent.

**Composer tray**:
The card joined to the top of the composer. It shows notices, activity and approval questions.
_Avoid_: banner stack, drawer

**Notice**:
A row in the composer tray that tells the user something, such as a usage warning. An info row is a notice that needs no action.
_Avoid_: banner, toast

### Handoffs and prompt cache

**Handoff**:
A transfer of work to a new chat. The agent writes a handoff document and a resume prompt, and the app opens a new chat with that prompt, unsent. `/compact` and a Project chat stay in one chat and start a new session instead.
_Avoid_: compaction

**Handoff brief**:
The short summary that starts the next session: goal, decisions, current state and next steps. Deep notes hold the longer reasons, and an early save writes both before the prompt cache expires.

**Digest**:
A saved summary of a chat that the app updates in the background without using provider quota.
_Avoid_: handoff brief

**Light copy**:
A new chat that starts from another chat's digest and newest messages, not its full history.

**Compaction**:
The provider's own way to shorten a session's history in place. In Leonidas it is only a backup for a handoff.
_Avoid_: handoff

**Expired thread**:
A thread whose prompt cache has expired, so the next message pays full price to read the context again. The cache filter in the sidebar shows or hides these threads.
_Avoid_: stale thread, cold thread

**Keep-warm**:
A switch on a chat that keeps its prompt cache from expiring for a set time.

### Agents and subagents

**Agent**:
Any AI that does work in a chat, as the main AI or as a subagent.

**Orchestrator**:
The lead agent that plans the work, gives parts to subagents and combines the results.
_Avoid_: orchestrator service (that is the server part)

**Subagent**:
An agent that does one part of the work for another chat, in its own child thread. The app shows it to users as a "helper".
_Avoid_: worker (that is the effect worker)

**Harness**:
The app around a model that gives it tools, rules and memory, such as Claude Code. Leonidas is one too, and it runs other harnesses.

**Workflow**:
The way that a kind of work gets done from start to finish: its steps, tools and checks.
_Avoid_: subagent workflow (that is a script)

**Subagent workflow**:
A script that runs many subagents in set steps and reports back to one chat.

**Grill**:
An interview in which an agent asks questions until a plan or idea is clear. The `grill-me` skill runs it.

**Spawn trigger**:
One of 5 cases in which an agent may start a subagent without a request: wide search, independent parts, a second opinion, a long run or planned execution. In planned execution the lead agent plans, a cheap subagent builds, and the lead agent checks the result.

**Model ranking**:
The list of ready models ordered by cost and fit for a spawn trigger. The cheap tier is its low-price group.

### Providers

**Provider**:
The AI service that runs an agent, such as Claude or Codex.

**Provider instance**:
One AI account set up in Leonidas. Several accounts can use the same provider.

**Runtime mode**:
The permission level of a chat: what the agent can do without asking, up to full access.
_Avoid_: interaction mode

**Interaction mode**:
Whether the agent works normally or only makes a plan.
_Avoid_: runtime mode

**Checkpoint**:
A saved state of the project files that a chat can compare with or go back to.

### Tasks

**Task**:
One piece of work on the task board. It can come from a card, the app itself or a GitHub issue.

**Task ID**:
The short name of a task that people say and write, such as LEO-123. The letters name the project.
_Avoid_: slug, issue number

**Card**:
The markdown file that holds a task in an AIOS, with its status and its `## Done when` list.
_Avoid_: ticket

**Issue**:
The public GitHub copy of a task. It holds the title and the checks, and no private notes.
_Avoid_: task, ticket

**Gate**:
One check that must pass before a task can close, written as a checkbox under `## Done when`. An approval gate also waits for a yes from the user.

**Request**:
A task that waits for a human answer, such as an approval or a question. Open requests show under "Needs you" on the Tasks page.

**Lane**:
Who does a task card: Hermes, Leonidas, a grill first, a draft, or a human.
_Avoid_: status group (that is a sidebar group), stage

**Stopping point**:
The note on a task that says where work stopped and what comes next.
_Avoid_: handoff

**Live plan**:
The agent's main steps for a chat, shown as a checklist in the reply and the details panel.

**Proof close**:
The automatic close of a task when every gate is ticked, its check passed and its code is on `main`.

**Merged**:
The state of a task whose pull requests are all merged but whose change is not released yet.
_Avoid_: landed, done

**Triage**:
The inbox for work that did not come from the team, such as an issue from a stranger. Nothing in it becomes a task until a team member accepts it.
_Avoid_: Needs you, backlog

**Daily review**:
The once-a-day list of tasks that need a human look, with a summary of what closed by proof.

**Retired task**:
A task that is no longer wanted. It is closed but its file stays, so history and links still work.
_Avoid_: deleted task

### Agents & board

**Saved agent**:
A named agent with its own model, tools, skills and limits, kept on the Agents page.
_Avoid_: subagent (in UI text), worker, bot

**Duty**:
The standing job of a saved agent: which cards it takes, when it wakes and how much it can finish alone. An agent is on duty while its Duty is switched on.
_Avoid_: lane, job, cron, shift, always-on, active, enabled, claimer, owner

**Autonomy level**:
How far a saved agent goes alone: Stop at review, or Full finish.
_Avoid_: autopilot, trust mode, permission mode

**Stage**:
One column of the task board, such as To do, Review or Land.
_Avoid_: lane, step, phase

**Reviewer**:
A saved agent whose Duty is to check a card's work before it lands.
_Avoid_: checker, verifier, QA

**Steward**:
The background supervisor of the task board. It looks for duplicate cards, stuck runs and cards that go in circles.
_Avoid_: reviewer, dispatcher, lead, board keeper

### Shipping

**Pull request**:
The proposed change that delivers a task. It is a complete record by itself when no task exists.
_Avoid_: task (a task plans the work)

**Land**:
To add a change to `main` after its checks pass. A landing is not a release: a team release publishes it later.
_Avoid_: ship, release

**Merge queue**:
The line of finished branches that are checked and added to `main` one at a time. See [Invoke-MergeQueue.ps1](./scripts/Invoke-MergeQueue.ps1).

**Local build**:
A version of the app made on the owner's computer and run in the installed app. It is `main` plus every approved change that has not landed.
_Avoid_: hot apply, live build, dev build

**Approved change**:
A change that the owner accepted after an agent showed it. It joins the local build at once and lands later.

**Test period**:
The 2 hours between approval and landing, when the owner can still remove a change.

**Team release**:
A version published to all users once a day at 8 AM Pacific time, from the newest commit on `main` that passed its checks.

**Safe point**:
A moment between two commands when an agent can stop and later continue with no lost work.

### Automations and saved items

**Automation**:
Anything that runs without a person starting it, such as a scheduled task, a Git hook or a watcher.

**Scheduled task**:
A saved prompt that starts a chat on a schedule or when a webhook calls it.

**Saved item**:
A prompt or note kept in the app to use again.

### Side panel, images and dictation

**Surface**:
One pane in the right panel of a chat, such as a browser, a diff, a terminal or a file.
_Avoid_: tab, panel

**Browser**:
The surface that shows a web page, to preview an app and pick elements for a chat.
_Avoid_: preview

**Incognito**:
A browser window in the app with no saved logins, deleted when the app closes. Agents use it to test the app as a first-time user.

**Image source**:
A service that makes images for the Images tab, on this computer or in the cloud.

**Leonidas Scribe**:
The speech-to-text app that works with Leonidas. It types what you say and records meetings.

**Dictation preview**:
The muted text that Scribe shows in the composer while you still speak.
_Avoid_: ghost text, live transcript

**Snip**:
A screenshot that the user takes with Leonidas, of a screen, an area, a window or one control in it.
_Avoid_: capture, SnapShot

**Composer capture**:
The state in which a Scribe dictation goes into the Leonidas composer and not into another app.

**Copy count**:
The number of times the copy button of a code block or quote block in an agent reply was used in one thread. Blocks with the same text share it. Nobody can reset it.
_Avoid_: copy tracker, used mark

### Settings and help

**Setting**:
A saved user choice that has no single best answer for most users. An advanced setting sits in the folded "Advanced settings" part at the end of its section.

**Game Mode**:
The switch that tells agents the user is playing a game. Agents work as normal unless the strict level is on, which stops heavy work.

**New user**:
The reader for all help text in the app. They have typed questions into ChatGPT, know no AI terms and fear that they will break something.

**Guide**:
The plain-language text that explains one feature. The hover card, the tour, Help and the update spotlight all show it.

**Word help**:
The feature that marks hard words in an AI reply and explains each one in a card. Each explained word is a word entry.

### Engine words

Names from the server and app code. Use them in code work, not in replies to the user.

**Command**:
A request to change saved state. An accepted command does not mean its follow-up work is done.

**Event**:
A saved fact that a command produced.

**Command receipt**:
The saved result of a command, which makes a retry safe.

**Orchestrator service**:
The server part that takes commands one at a time and decides which events they produce.
_Avoid_: orchestrator (that is the lead agent)

**Projection / read model**:
A saved view of current state, built from events.

**Outbox effect**:
A follow-up action saved together with the events, such as starting a provider turn.

**Effect worker**:
The server worker that runs outbox effects and reports their results as new commands.

**RPC policy**:
The permission scope and metrics category declared for each WebSocket call.

**Driver**:
The integration for one kind of provider.

**Adapter**:
The layer that translates one provider's own protocol into Leonidas commands and events.

**Model traits**:
The options that apply to one model on one provider, such as effort and speed.

**Checkpoint baseline**:
The checkpoint taken before the work that a diff compares.

**Turn diff**:
The file changes that belong to one turn.

**Pull request link**:
The saved connection between a thread and one pull request. A thread can have several.

**Pull request sync**:
The server worker that refreshes the status of linked pull requests.

**Current pull request**:
The one linked pull request that a thread shows when there is room for only one.

**Context record**:
The data behind one chip in the composer, such as a file or an image.

**Context reference**:
One mention of a context record in the message text. Several mentions can share one record.

**Attachment binding**:
The connection from a context record to its uploaded file on the server.

**Pending background work**:
Commands or subagents that still run and will report back to the thread. The chat shows Waiting and sits with the working chats until the work ends.

**Service command**:
A command that runs until someone stops it, such as a dev server. A chat never waits for it. The other kind is a task command.
