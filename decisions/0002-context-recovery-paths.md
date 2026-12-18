---
type: decision
id: adr-0002-context-recovery-paths
title: "Separate Context Recovery Paths: Compaction, Handoff, and Digest Light Copy"
kind: event
owner: shared
generated: false
load: reference
status: Superseded by adr-0004-handoff-is-the-one-context-action
---

# Separate Context Recovery Paths: Compaction, Handoff, and Digest Light Copy

Leonidas keeps three distinct context-recovery mechanisms (in-place `Compaction` (`/compact`), cross-thread `Handoff`, and `Digest`-seeded `Light copy` forks) rather than collapsing them into one operation.

## Context

Provider sessions differ in how they support history trimming and prompt caching. In-place compaction mutates a live provider session while its cache is still warm, cross-thread handoff transfers distilled intent when switching threads or providers, and background rolling digests enable cheap `light` thread forks after a prompt cache expires without burning provider quota on full replay.

## Considered Options

- **Single unified compact action**: Cannot serve both in-place provider session trimming and zero-quota post-expiration restarts across providers.
- **Three explicit recovery concepts (Chosen)**: Keep `Compaction`, `Handoff`, and `Digest` / `Light copy` separate in contracts, services, and `CONTEXT.md`, with in-place `Resume from digest` tracked as planned.

## Consequences

- UI and documentation must name each recovery path clearly so users know whether history stays in the same thread (`Compaction`) or starts a linked thread (`Light copy`, `Handoff`).
