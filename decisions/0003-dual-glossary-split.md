---
type: decision
id: adr-0003-dual-glossary-split
title: "Dual Glossary Split: Engineering Domain vs User-Facing UI Copy"
kind: event
owner: shared
generated: false
load: reference
status: Active
---

# Dual Glossary Split: Engineering Domain vs User-Facing UI Copy

Leonidas maintains two intentionally separate glossaries: root `CONTEXT.md` for engineering and domain modeling, and `docs/user/glossary.md` for plain-language user-visible UI copy.

## Context

Internal architecture terms (`thread`, `turn`, `provider instance`, `worktree`, `subagent`, `orchestrator`) are precise in code, RPC contracts, and agent instructions, but confuse non-developer users in UI labels. Meanwhile, forcing plain UI labels (`chat`, `reply`, `AI account`, `separate copy`, `helper`) back into server contracts and schemas would cause pervasive churn across upstream code and persisted events.

## Considered Options

- **Single shared vocabulary everywhere**: Either leaks developer jargon into the UI or forces destructive renames across contracts and persisted projections.
- **Dual glossary boundary (Chosen)**: `CONTEXT.md` defines canonical domain/code terms; `docs/user/glossary.md` translates user-visible strings while explicitly leaving code identifiers unchanged.

## Consequences

- Documentation and reviews must specify whether a term applies to code/domain (`CONTEXT.md`) or UI text (`docs/user/glossary.md`), especially where a word is overloaded (such as `note` or `needs you`).
