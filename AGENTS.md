# Leonidas

Leonidas is a public fork of T3 Code (MIT). Guards enforce the hard rules: `scripts/agent-guard.mjs` (agent hook), `.vite-hooks/` (commit) and the merge queue. A block message names the fix.

- **Operator context:** if `../../AGENTS.md` exists, read it and the identity, soul and mode router files it names. Never copy personal data into this public repo.
- **Project words:** search [CONTEXT.md](./CONTEXT.md) for project-specific words. Fix entries the owner corrects.
- **Flow:** claim a worktree with `pwsh scripts/Start-AgentTask.ps1 -Task <slug> -Card <card>`. Install with `vp install --frozen-lockfile`. Finish with a pull request: push the branch, open the PR against the repository that `origin` names (`gh pr create -R <owner>/<repo>`), and give its link in your reply. Then do the **Local builds** step. The owner merges it.
- **Merge queue:** use it only when the owner asks you to land the work: `pwsh scripts/Invoke-MergeQueue.ps1 -Branch task/<slug> -Task <slug> -Wait`. It runs the checks and pushes to `main`. If `pwsh scripts/Invoke-MergeQueue.ps1 -Status` shows `lander: none` with entries waiting, run the script with no `-Branch` to start a lander.
- **Local builds:** a pull request does not reach the owner's app. When a change is committed and checked, show it, ask with your question tool (Approve or Change it), and after a yes run `pwsh -NoProfile -File scripts/Set-LocalChange.ps1 -Action Approve -Branch task/<slug> -Task <slug>`. Never approve for the owner. Follow [local-build](./.agents/rules/local-build.md).
- **Team releases:** automatic, daily at 8 AM Pacific. For a crash or data loss only, put `Release-Urgent: <reason>` in the fix commit, then run `pwsh scripts/Set-ReleaseControl.ps1 -Action ShipNow`.
- **Checks:** scoped only: `vp test run <files>`, `vp lint <files>`.
- **New user:** build each feature for a user with no AIOS, one provider or none, and none of the owner's data.
- **Release notes:** a user-visible commit needs a plain `Release-Note: <Added|Improved|Fixed|Changed|Removed> ...` trailer of 8 to 18 words. Follow `.agents/skills/leonidas-release/SKILL.md`.
- **Performance:** run the `performance-gate` skill before you call code done. A speed claim needs a before and after number.
- **Task cards:** file one only for work that another session picks up later.
- **UI work:** read [DESIGN.md](./DESIGN.md) first. Verify with the `test-leonidas-app` skill.
- **Phone web app:** each UI change must also work in a phone browser. Follow [phone-web](./.agents/rules/phone-web.md). The commit guard asks for a `Phone-Web:` trailer.
- **New-user checks:** [every-user](./.agents/rules/every-user.md).
- **Doop canvas:** keep it current. Follow [doop-canvas](./.agents/rules/doop-canvas.md). The commit guard asks for a `Doop:` trailer on UI commits.
