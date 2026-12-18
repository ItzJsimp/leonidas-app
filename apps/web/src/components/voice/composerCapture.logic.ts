/**
 * Pure rules for Composer capture:
 * - Deciding whether the focused Leonidas Chat window should claim a Scribe take
 * - Extracting high-signal Deepgram keyterms from project, git branch, and @-mentions
 * - Splicing a finished transcript back into a draft if the user switched threads mid-take
 */

const MAX_KEYTERMS = 24;

export interface FocusElementLike {
  readonly tagName: string;
  readonly isContentEditable?: boolean;
  getAttribute(name: string): string | null;
  closest(selector: string): unknown;
}

export interface ContainerLike {
  contains(node: unknown): boolean;
}

/**
 * True when the Leonidas Chat composer should claim Scribe takes:
 * - Window is focused & visible
 * - Focus is inside the composer, OR not inside any other editable/terminal/preview control
 */
export function isComposerCaptureEligible(
  activeElement: FocusElementLike | null,
  composerRoot: ContainerLike | null,
  windowFocused: boolean,
): boolean {
  if (!windowFocused) return false;
  if (!activeElement) return true;
  const tag = activeElement.tagName.toUpperCase();
  if (tag === "BODY" || tag === "HTML") return true;
  if (composerRoot && composerRoot.contains(activeElement)) return true;

  // Never steal Scribe paste from another input, textarea, contenteditable, terminal, or preview.
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return false;
  if (tag === "IFRAME" || tag === "WEBVIEW") return false;
  if (activeElement.isContentEditable) return false;
  const ce = activeElement.getAttribute("contenteditable");
  if (ce !== null && ce.toLowerCase() !== "false") return false;
  const role = activeElement.getAttribute("role");
  if (role === "textbox" || role === "searchbox" || role === "combobox") return false;
  if (activeElement.closest(".xterm, [data-terminal-surface], [data-browser-preview]")) {
    return false;
  }
  return true;
}

/** Extracts basename from a filesystem path (supports `/` and `\`). */
export function basenameOfPath(path: string | null | undefined): string | null {
  if (!path) return null;
  const trimmed = path.trim().replace(/[\\/]+$/, "");
  if (!trimmed) return null;
  const parts = trimmed.split(/[\\/]/);
  const last = parts[parts.length - 1]?.trim();
  return last && last.length > 0 ? last : null;
}

/**
 * Builds deduplicated Deepgram `keyterm` hints from active project, git branch,
 * and `@`-mentioned file paths in the composer prompt.
 */
export function extractComposerKeyterms(input: {
  readonly projectName?: string | null;
  readonly gitBranch?: string | null;
  readonly prompt?: string | null;
}): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string | null | undefined) => {
    if (!raw || out.length >= MAX_KEYTERMS) return;
    const term = raw.trim();
    if (term.length < 2 || term.length > 64) return;
    const key = term.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(term);
  };

  add(input.projectName);
  if (input.gitBranch) {
    const branch = input.gitBranch.trim();
    if (branch !== "main" && branch !== "master" && branch !== "HEAD") {
      add(branch);
      const slash = branch.lastIndexOf("/");
      if (slash >= 0 && slash < branch.length - 1) {
        add(branch.slice(slash + 1));
      }
    }
  }

  if (input.prompt) {
    // Match @path/to/FileName.tsx tokens
    const mentionRe = /(?:^|\s)@([^\s@,;:'"`()[\]{}<>]+)/g;
    for (const match of input.prompt.matchAll(mentionRe)) {
      const token = match[1];
      if (!token) continue;
      const base = basenameOfPath(token);
      add(base);
      if (base) {
        const dot = base.indexOf(".");
        if (dot > 1) add(base.slice(0, dot));
      }
    }
  }

  return out;
}

/**
 * Splices committed dictation text into a draft prompt at a saved character offset
 * (used when the user switches threads mid-take before polish finishes).
 */
export function spliceDraftText(existing: string, offset: number | null, inserted: string): string {
  const clean = inserted.trim();
  if (!clean) return existing;
  const pos = offset === null ? existing.length : Math.max(0, Math.min(offset, existing.length));
  const before = existing.slice(0, pos);
  const after = existing.slice(pos);
  const needsLead = before.length > 0 && !/\s$/.test(before);
  const needsTrail = after.length === 0 || !/^\s/.test(after);
  return `${before}${needsLead ? " " : ""}${clean}${needsTrail ? " " : ""}${after}`;
}

export interface CommittedTranscriptMarker {
  readonly seq: number;
  readonly at: string | null;
}

/**
 * Decides whether a captured transcript snapshot represents a new take that has not
 * yet been committed in this environment. Uses the engine timestamp (t) so a
 * stream resubscribe (which resets 	ranscriptSeq to 0) never silently drops new takes,
 * while still preventing split panes or remounts from double-inserting the same take.
 */
export function shouldCommitCapturedTranscript(
  prev: CommittedTranscriptMarker | undefined,
  current: {
    readonly seq: number;
    readonly at: string | null;
    readonly captureTarget: string | null;
    readonly transcript: string;
  },
): boolean {
  if (!current.captureTarget || !current.transcript || current.seq === 0) {
    return false;
  }
  if (!prev) return true;
  if (current.at && prev.at) {
    if (current.at !== prev.at) return true;
    return current.seq > prev.seq;
  }
  return current.seq !== prev.seq;
}
