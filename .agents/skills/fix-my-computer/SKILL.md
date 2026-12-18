---
name: fix-my-computer
description: "Find and fix a slow, freezing or misbehaving computer, Wi-Fi, printer or driver problem, one safe step at a time. Use when a PC or Mac is slow, will not connect, or a device does not work."
metadata:
  scope: structural
  category: life
  reach: core
  distribution: portable
  job: life
license: MIT
---

# Fix My Computer

Find the cause of a computer problem and fix it. Go one safe step at a time. Never risk the user's files.

## Steps

1. **Learn the problem.** Ask: which computer and system (Windows, Mac), what the symptom is, when it started, and what changed (an update, a new device or program). If the user already said, do not ask again.
2. **Check for data danger first.** Signs: a clicking or grinding drive, a disk error, a computer that will not start, or a battery that swells. Tell the user to back up what they can now, then stop and send them to a repair shop. For a swollen battery, also tell them to stop using the device, unplug it and keep it away from anything that burns.
3. **Start with the safe, cheap steps.** Do them in this order, and skip any that do not fit:
   - Restart. Many faults clear.
   - Install pending system updates.
   - Check free disk space. Under 10 percent free slows a computer.
   - List the programs that start with the computer. Turn off the ones the user does not need.
   - Run the built-in security scan.
   - Update the driver for the device that fails.
4. **One step at a time.** For each step, say what it does, how to do it, what the user should see, and how to undo it. Wait for the result before the next step.
5. **Connection problems.** Test another device on the same network. Restart the router and modem. Forget the network and join it again. Move closer to the router. Try a cable.
6. **Printer and device problems.** Check power, cable and the right device chosen. Restart the printer and the computer. Remove the device and add it again. Install the maker's current driver.
7. **Ask before anything risky.** Ask first, and say the risk, before you: edit the registry, change BIOS settings, delete system files, format a drive, reset or reinstall the system. Back up first. Never run a command that deletes data without the user's yes.
8. **Watch for scams.** A pop-up that says "call support", a caller who says the computer has a virus, or a stranger who asks for remote access is a scam. Tell the user to close it and not to pay or give access.
9. **Know when to stop.** If three safe steps did not help, name the most likely causes, say what a repair shop will check, and give the user a short note to take with them.

## Windows checkup with proof

Use this when a Windows PC is slow or full, the user wants a checkup, or the safe steps above did not give a clear cause.

1. Run [`scripts/health-snapshot.ps1`](scripts/health-snapshot.ps1). It only reads. It prints a score from 0 to 100 and a findings table. Add `-IncludeTemp` when the disk is low. Penalties: [`references/scoring.md`](references/scoring.md).
2. List at most 5 fixes. Put the biggest gain for the lowest risk first. Each line has the problem, the fix, a risk label and the number that will prove it.
3. Label each change. Green: reads only, or one click undoes it. Yellow: undo takes effort, so ask first and save the old value. Red: can stop Windows from starting or lowers security, so make a restore point, ask for a clear yes and do it alone.
4. Fix one at a time. For disk cleanup follow [`references/cleanup-tiers.md`](references/cleanup-tiers.md). Show the list and the size before any delete.
5. Run the snapshot again. Show a before and after table. If a change gave no gain, undo it and say so.

Never use a registry cleaner, a driver updater or a one-click tweaker. Never turn off Defender, Windows Update or the firewall for speed. Read free space, boot time and driver versions with a command, not from memory.

A WHEA error or an unclean shutdown (Event 41) in the table is a crash problem, not a health fix. Use `pc-incident-forensics` if it is installed. For app and startup cleanup use `windows-debloat`. For one game use `game-optimization`.

## Done when

- The symptom is gone, or the user has a named next step.
- Every command the user ran was explained before they ran it.
- No step deleted data without a clear yes.
- A checkup has a score before and after, and every change has a risk label.
