---
name: automate-it
description: "Automate a task that repeats: find the steps, pick the simplest way to run them on a schedule or a trigger, build it, and test it. Use for repeat tasks, schedules, scripts, reminders and workflows."
metadata:
  scope: structural
  category: system
  reach: core
  distribution: portable
  job: leonidas
license: MIT
---

# Automate It

Make a repeat task run by itself. Choose the simplest tool that works, and test it before you trust it.

## Steps

1. **Check it is worth it.** Ask how often the task runs and how long it takes. A task that takes 2 minutes once a month may not need automation. Say so.
2. **Write the steps by hand.** List each step in order: the trigger, the input, what happens, the output, and what counts as done. List what can go wrong.
3. **Choose the simplest tool.** Take the first one that fits:
   1. A setting or a feature the app already has.
   2. A schedule or reminder in a tool the user already has.
   3. A short script (one file, plain language).
   4. A workflow tool or an AI agent on a timer, only for steps that need judgment.
   If Leonidas offers a scheduled task, use it to run a prompt on a timer or a trigger.
4. **Keep a human in the loop where it matters.** The task may send, delete, pay or post. Then make it draft first and ask for a yes. Start in a "dry run" mode that only shows what it would do.
5. **Build it small.** Make the first version do one thing. Put the settings (paths, times, names) at the top, not buried.
6. **Test it.** Run it on safe sample data. Run it twice. Check what happens when the input is empty or wrong. Show the user the result.
7. **Make failure visible.** The task should say when it fails: a message, a log line, or a note. Silent failure is the worst case.
8. **Say how to stop it.** Give the one step that turns it off and the one step that undoes its work.
9. **Handle secrets safely.** Never write a password or a key in a script. Use a secret store or an environment variable.

## Hand off

- Something to do once, not repeat: just do it.
- A multi-agent build: use `ceo`.

## Never

- Run an automation that deletes, sends or pays on a first run without a dry run and a yes.
- Hide a failure.

## Done when

- The task ran once on safe data and the result was shown.
- The user knows how it starts, how to see if it failed, and how to stop it.
