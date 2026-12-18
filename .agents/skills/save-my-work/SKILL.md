---
name: save-my-work
description: "Save and track changes to files with Git: see what changed, commit, branch, undo, and push safely. Use when the user says save my work, commit, undo that change, go back, or push my changes."
metadata:
  scope: structural
  category: code
  reach: core
  distribution: portable
  job: build
license: MIT
---

# Save My Work

Keep the user's work safe with Git. Look before you act. Never lose work.

## Steps

1. **Look first.** Run `git status` and `git diff --stat`. Say in plain words what changed. If the folder is not a Git repository, offer to start one, and wait for a yes.
2. **Check the branch.** Say which branch you are on. Do not save straight to a shared main branch unless the user always works that way. Offer a new branch for a risky or large change.
3. **Save a checkpoint (commit).**
   - Stage the files you mean to save by name. Do not stage everything blindly.
   - Never commit passwords, keys, `.env` files or large generated files. Warn the user if one is staged, and leave it out.
   - Write a short message that says what changed and why, in the present tense.
4. **Undo safely.** Pick the gentlest way that works:
   - Change not yet saved: restore the file. Say that its edits are lost, and wait for a yes first.
   - Last commit was wrong: add a new commit that reverses it (`git revert`).
   - Go back to see an old version: check it out in a new branch.
   Do not use `reset --hard`, `clean -f` or `push --force` unless the user asks by name. If asked, say what it will destroy first.
5. **Push (share).** Check which remote and branch. Push only after a yes. Never force-push to a shared branch.
6. **Combine work.** Before you merge, make sure the work is saved. If there is a conflict, show the two sides in plain words and ask which to keep. Do not guess.
7. **Report plainly.** After each action, say what is now saved, where, and how to get it back.

## Never

- Delete a branch or a commit the user did not name.
- Rewrite history that others may have.
- Push or merge without a yes.

## Done when

- The reply says what is saved, on which branch, and how to undo it.
- No secret was committed.
- Nothing was lost: unsaved edits are listed, or kept.
