---
type: decision
id: adr-0004-handoff-is-the-one-context-action
title: "Handoff Is the One Context Action: New Session in the Same Chat"
kind: event
owner: shared
generated: false
load: reference
status: Superseded by adr-0006-handoff-opens-a-new-chat
---

# Handoff Is the One Context Action: New Session in the Same Chat

Leonidas gives users one context action, `Handoff`. A handoff ends the thread's current provider session and starts a new session in the same thread, seeded with a plain-text handoff brief that the outgoing agent writes. Provider-native compaction stays only as an engine backstop. This supersedes [ADR-0002](./0002-context-recovery-paths.md), which kept compaction, handoff and digest light copies as three user-facing paths.

## Context

Long chats fill the context window. Users moved to new chats by hand: `/session-handoff` wrote a file, the user copied a resume prompt into a new chat, and nothing linked the two chats. Compaction differs per engine. OpenAI and OpenRouter compaction items are encrypted, Claude drops thinking blocks at the cut, and no engine's compacted state can move to another provider. Native auto-compaction cannot be turned off on every engine. One app thread can already hold several provider sessions, because a model switch starts a new session and shows a handoff row.

## Considered Options

- **Keep three user-facing paths (ADR-0002):** users must learn when to compact, hand off or light-copy. Compaction cannot cross providers.
- **New linked thread per handoff, merged in the sidebar:** needs a new chain model, cross-thread navigation and sidebar grouping.
- **New session in the same thread (chosen):** reuses the model-switch path. The sidebar keeps one row, the timeline keeps every message, and a session card marks each cut.

## Consequences

- The brief is plain text, so a handoff works on every engine and allows a provider or model change at the cut.
- The outgoing agent writes the brief on a warm cache. The `Digest` writes it when the cache is cold or the quota is spent. Early save writes it before an idle thread's cache expires.
- Encrypted provider reasoning does not carry over. Deep notes and a search over earlier sessions' transcripts and saved reasoning replace it.
- Handoff fires near 55% context, before native auto-compaction (about 90% or more), and `/compact` runs a handoff inside Leonidas.
- Large chats keep every message in one thread. Earlier sessions fold behind their session card and page in on demand.
- Forks and light copies stay separate: they make a new thread by design.
