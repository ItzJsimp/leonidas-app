---
name: catch-up
description: "Get the user back into an old thread, or close it when the work is no longer needed. Use when the user says catch up or catch me up."
source: "https://github.com/t3dotgg/tstack (skills/catch-up and skills/leaving-pr-comments, MIT, commit b4260d8, adapted for Leonidas)"
license: MIT
metadata:
  scope: structural
  category: flow
  reach: core
  distribution: portable
  job: build
---

# Catch Up

Credit: adapted from [t3dotgg/tstack](https://github.com/t3dotgg/tstack) (MIT). See [LICENSE](LICENSE).

Get the user back into flow on an old thread with minimal effort to read, or clear it out if the work is no longer needed.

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
4. **Settle:** if every close and comment succeeded, settle the thread as your last tool call (in Leonidas: `leo_thread_organize`), then post a short receipt. On any failure, report the blocker and leave the thread unsettled.

## 2B. CONTINUE: modernize and explain

1. **Modernize:**
   - Read the default-branch changes since the work started. Look for conflicts in meaning (changed APIs, invariants, deleted or moved paths). A clean rebase does not prove that the implementation still fits.
   - If the goal holds but the implementation no longer fits, stop before you push. Put the smallest credible rewrite in the summary.
   - Otherwise rebase the thread's branch onto the fresh base. Use a temporary worktree if the active one has uncommitted user edits. Verify intent with `git range-diff`, run focused checks, and push with `--force-with-lease` against the head SHA from before the rebase.
   - With no PR yet, rebase a clean local branch onto the latest base and leave uncommitted edits untouched.
   - If the work is already on the default branch with no separate branch, do not rewrite history. Report the state.
2. **Explain:** leave the thread unsettled. Write a summary in plain English that the user can scan in 15 seconds, with no commit logs and no diff narration:
   - **What this is:** one sentence on the problem and why it still matters.
   - **Where it is:** PR or issue link, what is built, rebase or rework status, and live CI and review state.
   - **What is left:** 1 to 3 bullets on real blockers or remaining work.
   - **Next step:** one concrete action or one decision, recommendation first.

## GitHub comments

Start every comment that you post for the user with this note, then write the comment below it:

```md
> [!NOTE]
> 🤖 **<model> responding on behalf of <user>**
```

Use the model name that the harness reports. Lead with the conclusion, cite the evidence, and check the text for secrets and private details before you post. After you post, verify that GitHub returned the comment URL.

## Done when

- The reply states DROP or CONTINUE with the evidence for it.
- DROP: `gh pr view <number> --json state,comments` shows each closed PR and each posted comment, task-started resources are stopped or listed, and the thread is settled.
- CONTINUE: `git status -sb` and `gh pr checks <number>` support the reported state and the summary has all four parts.
