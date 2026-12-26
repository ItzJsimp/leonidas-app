import { type ProjectListVaultNotesResult, VAULT_NOTES_DIRECTORY } from "@t3tools/contracts";

import { parseVaultNote, STARTER_VAULT_NOTES, type VaultNote } from "./LeonidasVault.logic";

const SAVE_DELAY_MS = 500;

export interface VaultNotebookIo {
  readonly list: () => Promise<ProjectListVaultNotesResult | null>;
  /** `expected` is the text on disk the edit started from. Undefined for a new file. */
  readonly write: (
    path: string,
    contents: string,
    expected: string | undefined,
  ) => Promise<"saved" | "changed" | "failed">;
  readonly remove: (name: string) => Promise<boolean>;
  /** Notes from before the vault moved to files. Null when there are none left to move. */
  readonly readLegacy: () => string | null;
  readonly markLegacyMoved: () => void;
}

export interface VaultSnapshot {
  readonly loaded: boolean;
  readonly error: "load" | "save" | null;
  readonly notes: ReadonlyArray<VaultNote>;
}

interface VaultFile {
  readonly contents: string;
  /** The text on disk, or null when this note has no file yet. */
  readonly base: string | null;
  readonly updatedAt: number;
}

const nameOf = (path: string) => path.split("/").at(-1) ?? path;

/** Puts `title` where `parseVaultNote` reads it: the frontmatter, else the first heading. */
function withNoteTitle(contents: string, title: string): string {
  const frontmatter = /^---\r?\n[\s\S]*?\r?\n---/.exec(contents)?.[0];
  if (frontmatter !== undefined) {
    const next = /^title:.*$/m.test(frontmatter)
      ? frontmatter.replace(/^title:.*$/m, () => `title: ${title}`)
      : frontmatter.replace(/^---/, () => `---\ntitle: ${title}`);
    return next + contents.slice(frontmatter.length);
  }
  return /^#\s+.+$/m.test(contents)
    ? contents.replace(/^#\s+.+$/m, () => `# ${title}`)
    : `# ${title}\n\n${contents}`;
}

/**
 * The Vault notes of one project, kept as Markdown files. Vault and 3D Graph share one instance,
 * so an edit in one shows in the other.
 */
export class VaultNotebook {
  private files = new Map<string, VaultFile>();
  /** A keystroke changes one file, so the others are not parsed again. */
  private readonly parsed = new WeakMap<VaultFile, VaultNote>();
  private snapshot: VaultSnapshot = { loaded: false, error: null, notes: [] };
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private work: Promise<void> = Promise.resolve();
  /** Starter notes stay in memory until the first edit, so a look at the Vault writes no files. */
  private untouchedStarters = false;
  /** Set only for a vault with no folder, so a user who removes the ignore file keeps it removed. */
  private needsGitignore = false;

  constructor(private readonly io: VaultNotebookIo) {}

  readonly getSnapshot = (): VaultSnapshot => this.snapshot;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Reads the folder. Edits that are not saved yet stay as they are. */
  load(): Promise<void> {
    return this.enqueue(async () => {
      const listed = await this.io.list().catch(() => null);
      if (listed === null) {
        this.publish("load");
        return;
      }
      this.adopt(listed);
      this.needsGitignore = !listed.exists;
      const legacy = this.legacyNotes();
      for (const note of legacy) {
        this.files.set(this.freePath(nameOf(note.path)), {
          contents: withNoteTitle(note.content, note.title),
          base: null,
          updatedAt: Date.now(),
        });
      }
      if (!listed.exists && this.files.size === 0) {
        this.untouchedStarters = true;
        for (const note of STARTER_VAULT_NOTES) {
          this.files.set(note.path, {
            contents: note.content,
            base: null,
            updatedAt: note.updatedAt,
          });
        }
      }
      this.publish(this.snapshot.error === "save" ? "save" : null, true);
      if (legacy.length > 0 && (await this.saveAll())) this.io.markLegacyMoved();
    });
  }

  edit(path: string, contents: string): void {
    const file = this.files.get(path);
    if (!file || file.contents === contents) return;
    this.files.set(path, { ...file, contents, updatedAt: Date.now() });
    this.changed();
  }

  rename(path: string, title: string): void {
    const file = this.files.get(path);
    if (file) this.edit(path, withNoteTitle(file.contents, title));
  }

  /** Adds a note and returns its path. */
  create(): string {
    let number = 1;
    while (this.files.has(`${VAULT_NOTES_DIRECTORY}/untitled-note-${number}.md`)) number += 1;
    const path = `${VAULT_NOTES_DIRECTORY}/untitled-note-${number}.md`;
    const contents = `# Untitled Note ${number}\n\nWrite your note here. Link to another note with [[Note Title]]. Add a #tag to group notes.`;
    this.files = new Map([[path, { contents, base: null, updatedAt: Date.now() }], ...this.files]);
    this.changed();
    return path;
  }

  remove(path: string): Promise<void> {
    return this.enqueue(async () => {
      const file = this.files.get(path);
      if (!file) return;
      if (file.base !== null && !(await this.io.remove(nameOf(path)).catch(() => false))) {
        this.publish("save");
        return;
      }
      this.files.delete(path);
      this.changed();
    });
  }

  retry(): Promise<void> {
    return this.snapshot.error === "load"
      ? this.load()
      : this.enqueue(async () => {
          await this.saveAll();
        });
  }

  private changed(): void {
    this.untouchedStarters = false;
    this.publish(this.snapshot.error);
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.enqueue(async () => {
        await this.saveAll();
      });
    }, SAVE_DELAY_MS);
  }

  /** One disk job at a time, so a save never races a read or a delete. */
  private enqueue(job: () => Promise<void>): Promise<void> {
    this.work = this.work.then(job, job);
    return this.work;
  }

  private async saveAll(): Promise<boolean> {
    if (this.untouchedStarters) return true;
    // Notes can be private. The ignore file goes first, so Git never sees a note without it.
    if (this.needsGitignore) {
      const result = await this.io
        .write(`${VAULT_NOTES_DIRECTORY}/.gitignore`, "*\n", undefined)
        .catch(() => "failed" as const);
      if (result !== "saved") {
        this.publish("save");
        return false;
      }
      this.needsGitignore = false;
    }
    let ok = true;
    for (const [path, file] of this.files) {
      if (file.contents === file.base) continue;
      const result = await this.io
        .write(path, file.contents, file.base ?? undefined)
        .catch(() => "failed" as const);
      if (result === "failed") {
        ok = false;
      } else if (result === "saved") {
        const current = this.files.get(path);
        if (current) this.files.set(path, { ...current, base: file.contents });
      } else {
        ok = (await this.keepBoth(path)) && ok;
      }
    }
    this.publish(ok ? null : "save");
    return ok;
  }

  /** Another writer changed the note: its text stays, and the user's text goes to a copy. */
  private async keepBoth(path: string): Promise<boolean> {
    const mine = this.files.get(path);
    if (!mine) return true;
    const copy = this.freePath(nameOf(path).replace(/\.md$/, "-my-edits.md"));
    const listed = await this.io.list().catch(() => null);
    const saved = await this.io
      .write(copy, mine.contents, undefined)
      .catch(() => "failed" as const);
    if (listed === null || saved !== "saved") return false;
    // The user can type during the two disk calls, so take the text as it is now.
    const latest = this.files.get(path) ?? mine;
    this.files.set(copy, { ...latest, base: mine.contents });
    this.files.delete(path);
    this.adopt(listed);
    return true;
  }

  private adopt(listed: ProjectListVaultNotesResult): void {
    const onDisk = new Map(listed.notes.map((note) => [note.path, note]));
    for (const [path, file] of this.files) {
      if (file.contents !== file.base) continue;
      if (!onDisk.has(path) && file.base !== null) this.files.delete(path);
    }
    for (const note of listed.notes) {
      const file = this.files.get(note.path);
      if (file && file.contents !== file.base) continue;
      this.files.set(note.path, {
        contents: note.contents,
        base: note.contents,
        updatedAt: note.updatedAt,
      });
    }
  }

  private legacyNotes(): ReadonlyArray<VaultNote> {
    const saved = this.io.readLegacy();
    if (saved === null) return [];
    try {
      const parsed: unknown = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      return (parsed as VaultNote[]).filter(
        (note) =>
          typeof note?.content === "string" &&
          typeof note.title === "string" &&
          typeof note.path === "string" &&
          !STARTER_VAULT_NOTES.some((starter) => starter.content === note.content),
      );
    } catch {
      // The old text stays in browser storage, so it can still be recovered.
      return [];
    }
  }

  private freePath(name: string): string {
    const stem = name.replace(/\.md$/, "");
    let path = `${VAULT_NOTES_DIRECTORY}/${stem}.md`;
    for (let number = 2; this.files.has(path); number += 1) {
      path = `${VAULT_NOTES_DIRECTORY}/${stem}-${number}.md`;
    }
    return path;
  }

  private publish(error: VaultSnapshot["error"], loaded = this.snapshot.loaded): void {
    const ids = new Set<string>();
    const notes = [...this.files].map(([path, file]) => {
      const note = this.parsed.get(file) ?? parseVaultNote(path, file.contents);
      this.parsed.set(file, note);
      // Links and the map find a note by id, so two notes with one title need two ids.
      const stem = note.id || nameOf(path).replace(/\.md$/, "");
      let id = stem;
      for (let number = 2; ids.has(id); number += 1) id = `${stem}-${number}`;
      ids.add(id);
      return { ...note, id, updatedAt: file.updatedAt, createdAt: file.updatedAt };
    });
    this.snapshot = { loaded, error, notes };
    for (const listener of this.listeners) listener();
  }
}
