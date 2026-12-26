import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { VaultNotebook, type VaultNotebookIo } from "./vaultNotebook";

/** A vault folder in memory. `disk` is null until the folder exists. */
function setup(files: Record<string, string> | null, legacy: string | null = null) {
  const state = {
    disk: files as Record<string, string> | null,
    legacy,
    moved: false,
    fail: false,
    onWrite: (_name: string) => {},
  };
  const io: VaultNotebookIo = {
    list: async () => ({
      exists: state.disk !== null,
      notes: Object.entries(state.disk ?? {})
        .filter(([name]) => name.endsWith(".md"))
        .map(([name, contents]) => ({
          path: `.leonidas/vault/${name}`,
          contents,
          updatedAt: 1,
        })),
    }),
    write: async (path, contents, expected) => {
      if (state.fail) return "failed";
      const name = path.split("/").at(-1)!;
      state.onWrite(name);
      if (expected !== undefined && state.disk?.[name] !== expected) return "changed";
      state.disk = { ...state.disk, [name]: contents };
      return "saved";
    },
    remove: async (name) => {
      if (state.fail) return false;
      const { [name]: _gone, ...rest } = state.disk ?? {};
      state.disk = rest;
      return true;
    },
    readLegacy: () => (state.moved ? null : state.legacy),
    markLegacyMoved: () => {
      state.moved = true;
    },
  };
  return { state, notebook: new VaultNotebook(io) };
}
const settle = () => vi.advanceTimersByTimeAsync(600);

describe("VaultNotebook", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("creates a Markdown file for a new note", async () => {
    const { state, notebook } = setup({});
    await notebook.load();
    const path = notebook.create();
    await settle();
    expect(path).toBe(".leonidas/vault/untitled-note-1.md");
    expect(state.disk?.["untitled-note-1.md"]).toContain("# Untitled Note 1");
  });

  it("gives two new notes different files after a delete", async () => {
    const { notebook } = setup({});
    await notebook.load();
    const first = notebook.create();
    const second = notebook.create();
    await settle();
    await notebook.remove(first);
    const third = notebook.create();
    expect(new Set([second, third]).size).toBe(2);
    expect(new Set(notebook.getSnapshot().notes.map((note) => note.id)).size).toBe(2);
  });

  it("saves an edit and tells every open view", async () => {
    const { state, notebook } = setup({ "plan.md": "# Plan" });
    await notebook.load();
    const graph = vi.fn();
    notebook.subscribe(graph);
    notebook.edit(".leonidas/vault/plan.md", "# New plan");
    expect(graph).toHaveBeenCalled();
    expect(notebook.getSnapshot().notes[0]?.title).toBe("New plan");
    await settle();
    expect(state.disk).toEqual({ "plan.md": "# New plan" });
  });

  it("keeps both texts when an agent changed the note", async () => {
    const { state, notebook } = setup({ "plan.md": "# Plan" });
    await notebook.load();
    state.disk = { "plan.md": "# Agent plan" };
    notebook.edit(".leonidas/vault/plan.md", "# My plan");
    await settle();
    expect(state.disk).toEqual({ "plan.md": "# Agent plan", "plan-my-edits.md": "# My plan" });
  });

  it("keeps text typed while it makes the copy", async () => {
    const { state, notebook } = setup({ "plan.md": "# Plan" });
    await notebook.load();
    const path = ".leonidas/vault/plan.md";
    state.disk = { "plan.md": "# Agent plan" };
    state.onWrite = (name) => {
      if (name !== "plan-my-edits.md") return;
      state.onWrite = () => {};
      notebook.edit(path, "# My plan, longer");
    };
    notebook.edit(path, "# My plan");
    await settle();
    await settle();
    expect(state.disk).toEqual({
      "plan.md": "# Agent plan",
      "plan-my-edits.md": "# My plan, longer",
    });
  });

  it("keeps an edit and reports it when the save fails", async () => {
    const { state, notebook } = setup({ "plan.md": "# Plan" });
    await notebook.load();
    state.fail = true;
    notebook.edit(".leonidas/vault/plan.md", "# My plan");
    await settle();
    expect(notebook.getSnapshot()).toMatchObject({
      error: "save",
      notes: [{ content: "# My plan" }],
    });
    state.fail = false;
    await notebook.retry();
    expect(notebook.getSnapshot().error).toBeNull();
    expect(state.disk).toEqual({ "plan.md": "# My plan" });
  });

  it("does not bring back starter notes after the user deletes all notes", async () => {
    const { state, notebook } = setup({ "plan.md": "# Plan" });
    await notebook.load();
    await notebook.remove(".leonidas/vault/plan.md");
    await notebook.load();
    expect(notebook.getSnapshot().notes).toEqual([]);
    expect(state.disk).toEqual({});
  });

  it("shows starter notes in a new vault and writes nothing until the user edits", async () => {
    const { state, notebook } = setup(null);
    await notebook.load();
    const count = notebook.getSnapshot().notes.length;
    expect(count).toBeGreaterThan(1);
    expect(state.disk).toBeNull();
    notebook.edit(notebook.getSnapshot().notes[0]!.path, "# Mine");
    await settle();
    expect(Object.keys(state.disk ?? {}).filter((name) => name.endsWith(".md"))).toHaveLength(
      count,
    );
  });

  it("makes Git ignore a new vault before the first note is on disk", async () => {
    const { state, notebook } = setup(null);
    const written: string[] = [];
    state.onWrite = (name) => written.push(name);
    await notebook.load();
    notebook.create();
    await settle();
    expect(written[0]).toBe(".gitignore");
    expect(state.disk?.[".gitignore"]).toBe("*\n");
  });

  it("does not put the ignore file back after the user removes it to share notes", async () => {
    const { state, notebook } = setup(null);
    await notebook.load();
    notebook.create();
    await settle();
    delete state.disk![".gitignore"];
    notebook.create();
    await settle();
    await notebook.load();
    notebook.create();
    await settle();
    expect(state.disk).not.toHaveProperty(".gitignore");
  });

  it("writes no note while the ignore file cannot be saved", async () => {
    const { state, notebook } = setup(null);
    await notebook.load();
    state.fail = true;
    notebook.create();
    await settle();
    expect(notebook.getSnapshot().error).toBe("save");
    state.fail = false;
    await notebook.retry();
    expect(notebook.getSnapshot().error).toBeNull();
    expect(Object.keys(state.disk ?? {})[0]).toBe(".gitignore");
  });

  it("moves notes from the old browser storage to files once", async () => {
    const legacy = JSON.stringify([
      { id: "a", title: "Renamed", path: ".leonidas/vault/plan.md", content: "# Plan\n\nmine" },
    ]);
    const { state, notebook } = setup({ "plan.md": "# On disk" }, legacy);
    await notebook.load();
    await settle();
    expect(state.disk).toEqual({
      "plan.md": "# On disk",
      "plan-2.md": "# Renamed\n\nmine",
    });
    expect(state.moved).toBe(true);
  });

  it("leaves old notes in browser storage when they cannot be read or saved", async () => {
    const damaged = setup({}, "{broken");
    await damaged.notebook.load();
    await settle();
    expect(damaged.state.moved).toBe(false);

    const failing = setup({}, JSON.stringify([{ title: "A", path: "a.md", content: "# A" }]));
    failing.state.fail = true;
    await failing.notebook.load();
    await settle();
    expect(failing.state.moved).toBe(false);
  });
});
