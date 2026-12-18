# Disk cleanup tiers

Go from the lowest tier up. Stop when the drive is over 20% free. Show the item list and the size before each delete. Use `-LiteralPath` and never a wildcard on a folder you did not list.

| Tier | What | Risk | How |
| --- | --- | --- | --- |
| 1 | Recycle Bin, user temp files, thumbnail cache | green | `Clear-RecycleBin`, then delete files older than 7 days in `$env:TEMP` |
| 2 | Windows Update cache, Delivery Optimization cache, old Windows error reports | green | Settings, System, Storage, Temporary files. Or `cleanmgr /sageset` |
| 3 | Component store cleanup | yellow | `Dism /Online /Cleanup-Image /StartComponentCleanup` (never delete in `WinSxS` by hand) |
| 4 | Browser and app caches | green | Use each app's own clear-cache setting |
| 5 | Large files in Downloads and old installers | yellow | List the 20 biggest. The user picks. |
| 6 | Developer caches (package manager, build folders, container images) | yellow | Use the tool's own prune command, for example `npm cache clean --force` or `docker system prune` after the user agrees |
| 7 | Hibernation file | red | `powercfg /h off` removes Fast Startup and Hibernate. Ask first. |
| 8 | Move big folders to another drive | red | Use the app's own move setting. Never copy by hand and delete. |

## Never touch

- The Windows folder (except through the tiers above), `System Volume Information`, its `Installer` folder, `ProgramData\Microsoft`
- The page file `pagefile.sys` and the swap file
- Another user's profile folder
- A folder you did not list to the user
- Anything inside a game or app install folder. Use the launcher to remove it.

## After cleanup

Run the snapshot again. Report free space before and after, in GB. If the gain is under 1 GB, say so and stop.
