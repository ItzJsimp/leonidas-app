---
name: plan-my-time
description: "Plan a day, week or trip, keep a to-do list, and check or add to a calendar. Use when the user asks what to do first, for a schedule, a trip plan, a to-do list, or what is on their calendar."
metadata:
  scope: structural
  category: planning
  reach: core
  distribution: portable
  job: plan
license: MIT
---

# Plan My Time

Turn what the user must do into a short, realistic plan. Fewer items, clear order, real times.

## Steps

1. **Get the facts.** Ask only for what is missing: the date range, fixed events, deadlines, how much time and energy the user has, and travel time. If a calendar tool is connected, read it first. Do not ask for what it shows.
2. **List everything, then cut.** Write every task in one list. Mark each as must-do, should-do or nice-to-have. Move the nice-to-haves to a "later" list.
3. **Put the hard things in the best hours.** Ask when the user has the most energy. Put the hardest task there. Put admin and calls in low-energy hours.
4. **Build the plan.**
   - **A day:** a time-blocked list. Add breaks, meals, and 20 percent buffer. Show the top 3 outcomes for the day first.
   - **A week:** one line per day, with the top outcome and the fixed events.
   - **A trip:** the route and days first, then lodging, travel, a daily plan, and a packing list. Mark what must be booked early.
5. **Check it fits.** Add the hours. If the tasks need more time than exists, say so and offer what to drop. Never fill every minute.
6. **Keep a to-do list.** One line per task, with a due date if one exists. Group by must-do first. Mark done items. Ask once where the list should live (a file, or a tool the user has).
7. **Calendar.** Read events freely when a calendar tool exists. Before you add, move or delete an event, show the change and get a yes. Confirm the time zone.
8. **Close the loop.** End with the next action, and when to review the plan.

## Hand off

- A complex project with many steps and files: use `grill-me`, then `to-spec`.
- Notes and reference, not tasks: use `notes-keeper`.
- A stressful choice behind the plan: use `talk-it-through`.

## Never

- Invent an event, a price or an opening time. Say it is an estimate, or look it up.
- Change a calendar without a yes.
- Book or pay for anything.

## Done when

- Every task is in the plan or on the "later" list.
- The plan fits the hours that exist.
- The reply names the next action.
