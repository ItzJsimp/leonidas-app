import type { OrchestrationV2ProjectedTurnItem } from "@t3tools/contracts";

export interface ThreadMemoryFile {
  /** Host path with forward slashes, as the file viewer expects. */
  readonly path: string;
  readonly name: string;
}

// A Claude config folder keeps notes in projects/<slug>/memory/. An AIOS keeps them in memory/.
const CLAUDE_MEMORY = /(^|\/)\.claude[^/]*\/projects\/[^/]+\/memory\/.+\.md$/i;
const AIOS_MEMORY = /(^|\/)memory\/(.+\/)?[^/]+\.md$/i;

export function isMemoryPath(path: string): boolean {
  return CLAUDE_MEMORY.test(path) || AIOS_MEMORY.test(path);
}

const FAILED = new Set(["failed", "cancelled", "interrupted"]);

/** Memory files this chat wrote or edited, each once, newest write last. */
export function threadMemoryFiles(
  items: ReadonlyArray<OrchestrationV2ProjectedTurnItem>,
): ReadonlyArray<ThreadMemoryFile> {
  const found = new Map<string, ThreadMemoryFile>();
  for (const { item } of items) {
    if (item.type !== "file_change" || FAILED.has(item.status)) continue;
    for (const raw of item.changes?.map((change) => change.path) ?? [item.fileName]) {
      const path = raw.replaceAll("\\", "/");
      if (!isMemoryPath(path)) continue;
      found.delete(path);
      found.set(path, { path, name: path.slice(path.lastIndexOf("/") + 1) });
    }
  }
  return [...found.values()];
}
