---
type: decision
id: adr-0005-project-chat-reads-state-not-history
title: "Project Chat Reads State, Not History"
kind: event
owner: shared
generated: false
load: reference
status: Active
---

# Project Chat Reads State, Not History

Each project gets one long-lived `Project chat`. It stays coherent over weeks by reading saved state each turn (recent messages, open tasks with their `Stopping point`, and the `Project memory` file), not its full transcript. `Project memory` lives in app data per project, or in the AIOS project folder when one exists, never in the project repository.

## Context

Users run 10 to 20 threads at once. Work state lived only in thread transcripts, so a thread that auto-settled after 3 idle days took its decisions and next step out of sight. One provider session cannot hold weeks of history, and compaction drops detail. Claude Projects (beta) solves the same problem the same way: its coordinator reads recent messages, recent threads and project memory, never the full history.

## Considered Options

- **One provider session with compaction**: simplest, but each compaction drops detail with no record of what was lost.
- **Fresh provider session each day from a summary**: clear reset, but state between resets still lives in the transcript.
- **Read saved state each turn (Chosen)**: the thread row is permanent, the provider session is disposable, and durable state lives on tasks and in `Project memory`.
- **Memory in the repository**: versioned with code, but this repository is public and personal facts would leak.

## Consequences

- Detail that is not on a task or in `Project memory` can be lost. Agents must write decisions there in the same turn.
- Tasks need a `Stopping point` that the agent writes and the app fills from the digest when the agent did not.
- `Project memory` needs a size cap and a bounded write path, because every turn trusts its text.
- Source: grill log `logs/grill-sessions/2026-12-18-task-and-agent-workflow.md` in the AIOS.
