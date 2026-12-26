# Handoff audit, 2026-12-26

How the handoff worked before [ADR-0006](../../decisions/0006-handoff-opens-a-new-chat.md), what changed, and the five improvements with the most effect. Every finding comes from reading the code on `main` at `671e405169b`.

## Front end before the change

| Finding                                                                                                                                                                                 | Where                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Seven controls started a handoff: the composer button, the context meter row, `/handoff`, `/compact`, the 30-turn banner, the 45% reminder and the phone sheet. All called one handler. | `ChatView.tsx`, `onHandoff`                             |
| Both sessions had one thread id. The timeline only hid the rows before the newest handoff, so "Show session 1" drew them above the current ones.                                        | `foldBeforeNewestHandoff` in `handoffSessions.logic.ts` |
| The app showed no sign that the agent wrote a brief. The request was hidden from the timeline.                                                                                          | `isHandoffBriefMessageId` in `Orchestrator.ts`          |
| The chips "Deep notes · on request" and "Earlier sessions · searchable" show on every card, even when no deep notes exist.                                                              | `HandoffSessionCard.tsx`                                |

## Back end before the change

| Finding                                                                                                                                                           | Where                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| The server sent a hidden turn for a brief, waited up to 5 minutes, then started the next session at once. The user had no chance to change the model.             | `runThreadHandoff` in `Orchestrator.ts`                    |
| While it waited, the server read the full thread once a second. A long chat pays most.                                                                            | `HANDOFF_BRIEF_POLL_MS`                                    |
| The brief stayed in memory between the two turns. A server restart in that time lost the handoff with no message.                                                 | `pendingHandoffs` in `Orchestrator.ts`                     |
| The copy in `handoff-docs/` used the date and chat title as its name. A second handoff on the same day replaced the first.                                        | `writeHandoffDoc` in `ThreadHandoff.ts`                    |
| Three writers make three shapes of handoff: the server brief, the `session-handoff` skill, and the "Review old chats" prompt, which reads only the last 40 items. | `ThreadHandoff.ts`, `SKILL.md`, `threadSweepRun.ts`        |
| The automatic handoff is on by default and acts at 55% full.                                                                                                      | `IdleCompactionService.ts`, `autoHandoff` in `settings.ts` |

## What changed

- The button moved from the composer to the chat header. The phone keeps it in the chat settings sheet.
- A click sends the `session-handoff` skill. The app opens a new, unsent chat with the resume prompt.
- The old chat stays a separate chat. The new chat links to it.
- The header shows "Writing handoff" while the agent works. A reload does not lose the handoff.
- The automatic handoff no longer starts after a handoff turn. Without this, a turn that crossed 55% made the old chat continue the same work.

The server path stays for `/compact`, the automatic handoff and Project chats, so its findings above still apply there.

## Five improvements, most effect first

1. **Save the link and the draft on the server.** The new chat knows its old chat only from a line in the prompt, and the old chat has no link forward. A saved link gives "Part 2 of 3" with a click to each chat, and the draft appears on the phone too. Cost: a new relationship type, a saved draft and a migration.
2. **Make the automatic handoff ask first.** At 55% it still moves the chat to a new session in place, which is the behavior that the owner rejected. It can write the handoff and offer the new chat instead. This also leaves one kind of handoff to learn.
3. **Write the handoff while the cache is warm.** A click on a cold chat makes the agent read the full history again at full price. The early save already writes a brief before the cache ends, but only for users who turned on idle work. Reuse that brief for a cold chat.
4. **Move the open work too.** Queued messages, unsent text, the task card claim, watched pull requests and running helpers stay with the old chat. A short checklist in the new chat can move each one, with an optional line for the goal of the next chat.
5. **Check the handoff before the new chat opens.** Nothing checks that the document exists or that its file paths are real. A fast check without AI can test both, and test for the required sections and for secrets. Show a warning next to the prompt when one fails.
