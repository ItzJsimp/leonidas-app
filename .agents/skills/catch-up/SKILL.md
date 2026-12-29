---
name: catch-up
description: "Get the user back into an old thread, or close it when the work is no longer needed. Use when the user says catch up, catch me up or ketchup."
source: "https://github.com/t3dotgg/tstack (skills/catch-up and skills/leaving-pr-comments, MIT, commit b4260d8) and https://github.com/cursor/plugins (pstack/skills/ketchup, MIT), merged and adapted for Leonidas"
license: MIT
metadata:
  scope: structural
  category: flow
  reach: core
  distribution: portable
  job: build
---

# Catch Up

Credit: adapted from [t3dotgg/tstack](https://github.com/t3dotgg/tstack) and the `ketchup` skill in [cursor/plugins pstack](https://github.com/cursor/plugins/tree/main/pstack/skills/ketchup) (both MIT). See [LICENSE](LICENSE).

Get the user back into flow on an old thread with minimal effort to read, or clear it out if the work is no longer needed. Run the steps in order: check, then drop or continue, then report.

A "catch up" request authorizes these actions for this thread's own work: close its PRs and issues, post the teammate handoff comment, rebase its branch with `--force-with-lease`, clean up resources that the task started, and settle on Drop. Never merge or close a teammate's PR. Never force-push the default branch.

## 1. Check if the work is still needed

Fetch the latest `origin`. Verify against live GitHub and the current default branch:

- Is the PR already merged or closed? Is the commit already on the default branch?
- Does the problem still exist on the default branch (not fixed, removed, or made obsolete by newer architecture)?
- Is a core teammate further along (merged fix, or an open PR that is further along)?
- Is it still important enough to deserve the user's attention?

Choose **DROP** only when the evidence is clear. Choose **CONTINUE** when the work is still needed or when the call is borderline.

## 2A. DROP: close, notify, clean up, settle

1. **Close:** close this thread's open PRs and the obsolete issues that the thread opened, with a one-line reason. When you close in favor of a teammate's open PR, leave the shared issue open for that PR to close.
2. **Notify:** when you close in favor of a teammate's open PR, comment on that PR. Link the closed PR. Ask the teammate to tell the user if their PR will not merge.
3. **Clean up:** stop the processes and resources that the task started (dev servers, watchers, tunnels, previews, temporary databases and branches). Stop each one only by its recorded handle (task ID, or PID after you check its command line). Never stop by port, process name or pattern. Leave shared data, unknown items and the user's uncommitted files untouched, and list them. In Leonidas, call `leo_unwatch_pull_request` for a watched PR.
4. **Settle:** if every close and comment succeeded and no call waits on the user, settle the thread as your last tool call (in Leonidas: `leo_thread_organize`), then report (step 3). On any failure, report the blocker and leave the thread unsettled.

## 2B. CONTINUE: modernize

Leave the thread unsettled, modernize the work, then report (step 3).

- Read the default-branch changes since the work started. Look for conflicts in meaning (changed APIs, invariants, deleted or moved paths). A clean rebase does not prove that the implementation still fits.
- If the goal holds but the implementation no longer fits, stop before you push. Put the smallest credible rewrite in the report.
- Otherwise rebase the thread's branch onto the fresh base. Use a temporary worktree if the active one has uncommitted user edits. Verify intent with `git range-diff`, run focused checks, and push with `--force-with-lease` against the head SHA from before the rebase.
- With no PR yet, rebase a clean local branch onto the latest base and leave uncommitted edits untouched.
- If the work is already on the default branch with no separate branch, do not rewrite history. Report the state.

## 3. Report

The user wrote one last message before this request. Assume that they remember that message and nothing after it. Notifications and subagent results are not their messages.

**Gather.** Collect your work since that message, subagent reports and messages from other people in the chat. Check the live state of each PR, CI run and agent that the chat touched. Check each number against its source, and say so when you correct one.

**Voice.** Use plain words, like one person who catches up another. Say what changed for the user, not how you did it ("the tests pass"). Give a hash, path or command only when the user needs it to act. Name each PR, branch and agent by a name the user knows.

**Order:**

1. One sentence that names what waits on the user, or says that nothing does.
2. One sentence on what this thread is for and why it still matters, then DROP or CONTINUE with the evidence.
3. What happened, pictures first. Give one bullet for each thing the user asked for: the result, and whether it is done, still running, failed or not checked. Name each bug found and fixed. Keep this part under 100 words.
4. The calls that wait on the user.
5. One line on the remaining work that you can do yourself.

**Calls.** A call is a step that only the user can take: a choice, an approval, an action that cannot be undone, or access that you lack. Include each one that still waits, also one raised before their last message. The reply alone must be enough to decide:

- Give the call, your pick, what it changes for users, the evidence, the risk (also when it is low) and the link. Write "unknown" for a needed fact that you do not have.
- For a choice between options, give each option's gain and cost.
- When several items share a call, state the call once and give each item its own bullet, riskiest first. List each item, however long the list gets.

Then ask the calls with your question tool.

**Visuals.** Show the screenshots and videos that the work produced. Add a small diagram (at most 6 boxes) when a design, a PR stack or a before and after is easier to see than to read. Use only facts and captures that you have. When a visible change has no screenshot, write "No screenshot yet" and say what changed on screen.

## GitHub comments

Start every comment that you post for the user with this note, then write the comment below it:

```md
> [!NOTE]
> 🤖 **<model> responding on behalf of <user>**
```

Use the model name that the harness reports. Lead with the conclusion, cite the evidence, and check the text for secrets and private details before you post. After you post, verify that GitHub returned the comment URL.

## Done when

- The reply states DROP or CONTINUE with the evidence for it, and lists each call that waits on the user.
- DROP: `gh pr view <number> --json state,comments` shows each closed PR and each posted comment, task-started resources are stopped or listed, and the thread is settled unless a call waits.
- CONTINUE: `git status -sb` and `gh pr checks <number>` support the reported state and the report follows the order in step 3.
