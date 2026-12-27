# Get your change into the owner's local build (every agent, every provider)

The owner tests each change in the installed app before `main` and other users get it. This applies when `~/.t3/userdata/local-runtime/enabled` exists. A pull request alone never reaches the owner's app.

## When

| Moment                                               | Do this                                             |
| ---------------------------------------------------- | --------------------------------------------------- |
| The work is done, committed and checked              | Show it and ask: Approve or Change it               |
| The owner says yes, in any words                     | Run Approve at once. Do not ask a second time.      |
| You fixed a conflict or a failed check               | Run Update. The first yes still counts.             |
| New commits change what the owner approved           | Ask again, then run Approve                         |
| The work is half done, or only docs and tests change | Do not ask yet. For docs and tests, a PR is enough. |

## How

1. Show it: before and after screenshots for a visual change, or a plain account of what a code change affects.
2. Check that each user-visible commit has a plain `Release-Note:` line. The owner reads these lines in the app after the build applies.
3. Ask with your question tool: Approve or Change it. Never approve for the owner.
4. After a yes: `pwsh -NoProfile -File scripts/Set-LocalChange.ps1 -Action Approve -Branch task/<slug> -Task <slug>`.
5. Run it with `-Action Status`. Tell the owner that the change is approved. The build starts by itself.

## What happens next, without you

1. The app applies the build and shows the owner the notes.
2. The change lands on `main` 2 hours later, when the checks pass.
3. The next 8 AM Pacific release takes it to all users.

If a change conflicts or fails a check, its chat gets a message with the reason. Fix it that day, then run `-Action Update -Id <slug>`. Never write files in the `local-runtime` folder.
