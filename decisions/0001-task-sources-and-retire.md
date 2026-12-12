---
type: decision
id: adr-0001-task-sources-and-retire
title: "Task Sources and Non-Destructive Retire Model"
kind: event
owner: shared
generated: false
load: reference
status: Active
---

# Task Sources and Non-Destructive Retire Model

Leonidas tasks project from three sources (AIOS markdown cards in `tasks/`, the environment-local native board store, and GitHub issues) and close unwanted tasks via a `retired` status instead of file deletion.

## Context

Leonidas runs both for standalone users with no AIOS folder and for AIOS workspaces where markdown task cards live in git-tracked `tasks/` directories alongside GitHub issues. Unifying the task UI into Leonidas also requires line-preserving edits on markdown cards and preserving references from threads, child tasks, and history logs.

## Considered Options

- **Single database store with hard delete**: Breaks standalone Git-backed AIOS card workflows and loses audit history when tasks are dropped.
- **Multi-source projection with `retired` state (Chosen)**: Keep `aios_card`, `board`, and `github_issue` as explicit `source` kinds and replace deletion with `retired`.

## Consequences

- Callers must inspect `source` before assuming markdown frontmatter fields (such as `lane` or `## Done when` gates) exist on disk.
- Queries for active queues must explicitly exclude `parked` and `retired` statuses.
