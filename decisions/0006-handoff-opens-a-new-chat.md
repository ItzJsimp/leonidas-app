---
type: decision
id: adr-0006-handoff-opens-a-new-chat
title: "Handoff Opens a New Chat, Unsent"
kind: event
owner: shared
generated: false
load: reference
status: Active
---

# Handoff Opens a New Chat, Unsent

A handoff that the user starts sends the `session-handoff` skill to the agent of the chat. The agent writes the handoff document and a resume prompt. The app then makes a new draft chat with that prompt in the message box and sends nothing. This supersedes [ADR-0004](./0004-handoff-is-the-one-context-action.md) for handoffs that the user starts.

## Context

ADR-0004 kept one thread and started a new provider session in it. The owner used it and rejected it on 2026-12-26. Both sessions share one thread id, so the user cannot open session 1 as its own chat. "Show session 1" only adds its messages above the current ones. The new session also starts at once, so the user cannot change the model or the effort first. The Handoff button took too much room in the composer.

## Considered Options

- **Keep the new session in the same thread (ADR-0004):** one sidebar row, but no separate session 1 and no stop before the first turn.
- **Server creates the new thread and holds the prompt:** works when every window is closed. It needs a new command, a saved draft on the server and a migration.
- **Client makes a draft from the agent's reply (chosen):** uses the draft store that "New chat" already uses. No contract change and no migration.

## Consequences

- The button is in the chat header. It shows an icon only when the header is narrow, and it hides when the title needs the room. On a phone it is in the chat settings sheet. The context meter, `/handoff`, the 30-turn banner and the 45% reminder start the same flow.
- The new chat keeps the project, folder, branch, model, effort and permission mode of the old chat. The user can change each one before the first message.
- The prompt ends with a link to the old chat. The new chat shows "Continued from" with that link.
- A saved list of pending handoffs survives a reload. If the user is in another chat when the agent finishes, a toast offers the new chat and the screen does not move.
- The draft lives in the browser or window that started the handoff. Another device does not see it until the first message.
- The skill is optional. Without it, the message carries the steps itself.
- At 55% full, the app offers the new chat. It does not move the chat by itself.
- `/compact` and a Project chat still start a new session in the same chat. A project has one Project chat, so its handoff cannot move, and it still hands off by itself at 55%.
