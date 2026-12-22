import type { EnvironmentId } from "@t3tools/contracts";
import { useMemo, useState } from "react";
import {
  FileText,
  Plus,
  Network,
  Edit3,
  Trash2,
  Tag,
  Link as LinkIcon,
  Search,
  BookOpen,
  ArrowRight,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { type VaultNote, buildGraphDataFromNotes } from "./LeonidasVault.logic.ts";
import { LeonidasKnowledgeGraph3D } from "./LeonidasKnowledgeGraph3D.tsx";
import { useVaultNotebook } from "./useVaultNotebook";

export interface LeonidasVaultPanelProps {
  readonly environmentId: EnvironmentId;
  /** The project folder. A chat's own copy can be removed, and its notes with it. */
  readonly cwd: string;
  readonly initialView?: "vault" | "graph";
  readonly className?: string;
}

export function LeonidasVaultPanel({
  environmentId,
  cwd,
  initialView = "vault",
  className = "",
}: LeonidasVaultPanelProps) {
  const { notebook, notes, loaded, error } = useVaultNotebook(environmentId, cwd);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<VaultNote | null>(null);

  const [viewMode, setViewMode] = useState<"editor" | "graph" | "split">(
    initialView === "graph" ? "graph" : "split",
  );
  const [editorPreview, setEditorPreview] = useState<"edit" | "preview">("edit");
  const [searchFilter, setSearchFilter] = useState("");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);

  const activeNote = useMemo(() => {
    return notes.find((note) => note.path === activePath) ?? notes[0] ?? null;
  }, [notes, activePath]);
  const openNoteId = (id: string) => {
    const note = notes.find((candidate) => candidate.id === id);
    if (note) setActivePath(note.path);
  };

  // Compute 3D Graph Data
  const graphData = useMemo(() => {
    return buildGraphDataFromNotes(notes, { includeTags: true });
  }, [notes]);

  // Extract all unique tags
  const allTags = useMemo(() => {
    const tagsSet = new Set<string>();
    notes.forEach((note) => note.tags.forEach((t) => tagsSet.add(t)));
    return Array.from(tagsSet).sort();
  }, [notes]);

  // Filtered notes list
  const filteredNotes = useMemo(() => {
    const query = searchFilter.toLowerCase().trim();
    return notes.filter((note) => {
      if (selectedTag && !note.tags.includes(selectedTag)) return false;
      if (!query) return true;
      return (
        note.title.toLowerCase().includes(query) ||
        note.content.toLowerCase().includes(query) ||
        note.tags.some((t) => t.toLowerCase().includes(query))
      );
    });
  }, [notes, searchFilter, selectedTag]);

  const handleCreateNote = () => {
    setActivePath(notebook.create());
    setViewMode("editor");
  };

  // Backlinks for active note
  const activeBacklinks = useMemo(() => {
    if (!activeNote) return [];
    return graphData.backlinksByNoteId[activeNote.id] ?? [];
  }, [activeNote, graphData.backlinksByNoteId]);

  return (
    <div
      className={cn("flex h-full w-full bg-background text-foreground overflow-hidden", className)}
    >
      {/* Left Sidebar: Notes Navigator & Tags */}
      <div className="w-64 shrink-0 flex flex-col border-r border-border bg-sidebar">
        {/* Header */}
        <div className="p-3 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-primary" />
            <span className="font-semibold text-xs tracking-wider uppercase text-foreground">
              Leonidas Vault
            </span>
          </div>
          <button
            type="button"
            onClick={handleCreateNote}
            className="flex items-center gap-1 px-2 py-1 bg-primary hover:bg-primary/90 text-primary-foreground rounded text-xs transition font-medium"
            aria-label="Add a note"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New note</span>
          </button>
        </div>
        {error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-2 border-b border-warning/32 bg-warning-surface p-2 text-xs text-warning-foreground"
          >
            <p className="min-w-0 flex-1 basis-28">
              {error === "load" ? "Could not read your notes." : "Your last change is not saved."}
            </p>
            <Button size="xs" variant="outline" onClick={() => void notebook.retry()}>
              Try again
            </Button>
          </div>
        ) : null}

        {/* Search & Tag Filter */}
        <div className="p-2 border-b border-border space-y-2">
          <div className="flex items-center gap-2 px-2.5 py-1.5 rounded bg-muted/50 border border-border text-xs">
            <Search className="w-3.5 h-3.5 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search notes…"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="w-full bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
          </div>

          {/* Tags scroll bar */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 scrollbar-none text-2xs">
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              className={cn(
                "px-2 py-0.5 rounded transition",
                selectedTag === null
                  ? "bg-primary/15 text-primary border border-primary/30 font-medium"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
              )}
            >
              All
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
                className={cn(
                  "px-2 py-0.5 rounded whitespace-nowrap transition",
                  selectedTag === tag
                    ? "bg-primary/15 text-primary border border-primary/30 font-medium"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
                )}
              >
                #{tag}
              </button>
            ))}
          </div>
        </div>

        {/* Notes List */}
        <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
          {!loaded ? null : filteredNotes.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-6 text-center text-xs text-muted-foreground">
              <FileText className="w-8 h-8 mb-2 opacity-40 text-muted-foreground" />
              <p className="font-medium text-foreground">No notes found</p>
              <p className="mt-1 text-2xs text-muted-foreground">
                {searchFilter ? "Try another search term" : "Create your first note to get started"}
              </p>
              {!searchFilter && (
                <button
                  type="button"
                  onClick={handleCreateNote}
                  className="mt-3 px-2.5 py-1 text-2xs bg-primary text-primary-foreground rounded hover:bg-primary/90 transition font-medium"
                >
                  New note
                </button>
              )}
            </div>
          ) : (
            filteredNotes.map((note) => {
              const isActive = activeNote?.id === note.id;
              return (
                <div
                  key={note.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setActivePath(note.path)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      setActivePath(note.path);
                    }
                  }}
                  className={cn(
                    "group flex items-start justify-between p-2 rounded cursor-pointer transition text-xs",
                    isActive
                      ? "bg-accent text-accent-foreground border-l-2 border-primary font-medium"
                      : "hover:bg-muted/60 text-muted-foreground hover:text-foreground",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 font-medium truncate">
                      <FileText
                        className={cn(
                          "w-3.5 h-3.5 shrink-0",
                          isActive ? "text-primary" : "text-muted-foreground",
                        )}
                      />
                      <span className="truncate">{note.title}</span>
                    </div>
                    {note.tags.length > 0 && (
                      <div className="flex gap-1 mt-1 truncate">
                        {note.tags.slice(0, 2).map((t) => (
                          <span key={t} className="text-3xs text-muted-foreground">
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleting(note);
                    }}
                    className="opacity-0 pointer-coarse:opacity-100 group-hover:opacity-100 p-1 text-muted-foreground hover:text-destructive rounded transition"
                    aria-label="Delete note"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* View Switcher Bar at Bottom */}
        <div className="p-2 border-t border-border bg-muted/20 flex items-center justify-around text-xs">
          <button
            type="button"
            onClick={() => setViewMode("editor")}
            className={cn(
              "flex items-center gap-1 px-2.5 py-1 rounded transition",
              viewMode === "editor"
                ? "bg-primary text-primary-foreground font-medium"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
            )}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Note</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode("split")}
            className={cn(
              "flex items-center gap-1 px-2.5 py-1 rounded transition",
              viewMode === "split"
                ? "bg-primary text-primary-foreground font-medium"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
            )}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Split</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode("graph")}
            className={cn(
              "flex items-center gap-1 px-2.5 py-1 rounded transition",
              viewMode === "graph"
                ? "bg-primary text-primary-foreground font-medium"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
            )}
          >
            <Network className="w-3.5 h-3.5" />
            <span>Note map</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Editor Pane (visible in editor or split mode) */}
        {(viewMode === "editor" || viewMode === "split") &&
          (activeNote ? (
            <div className="flex-1 flex flex-col border-r border-border overflow-hidden bg-background">
              {/* Editor Toolbar */}
              <div className="p-3 border-b border-border flex items-center justify-between">
                <input
                  type="text"
                  value={activeNote.title}
                  onChange={(e) => notebook.rename(activeNote.path, e.target.value)}
                  className="bg-transparent text-base font-bold text-foreground focus:outline-none focus:border-b border-primary w-2/3"
                  placeholder="Note title"
                />

                <div className="flex items-center gap-1 bg-muted rounded p-1 border border-border text-xs">
                  <button
                    type="button"
                    onClick={() => setEditorPreview("edit")}
                    className={cn(
                      "px-2 py-0.5 rounded transition",
                      editorPreview === "edit"
                        ? "bg-background text-foreground shadow-xs font-medium"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditorPreview("preview")}
                    className={cn(
                      "px-2 py-0.5 rounded transition",
                      editorPreview === "preview"
                        ? "bg-background text-foreground shadow-xs font-medium"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    Preview
                  </button>
                </div>
              </div>

              {/* Note Tags & Links metadata bar */}
              <div className="px-4 py-2 bg-muted/20 border-b border-border flex items-center gap-3 text-xs text-muted-foreground">
                <div className="flex items-center gap-1">
                  <Tag className="w-3 h-3 text-primary" />
                  <span>Tags:</span>
                  {activeNote.tags.length > 0 ? (
                    activeNote.tags.map((t) => (
                      <span key={t} className="text-foreground font-mono text-2xs">
                        #{t}
                      </span>
                    ))
                  ) : (
                    <span className="text-muted-foreground/60">none</span>
                  )}
                </div>

                <div className="w-[1px] h-3 bg-border" />

                <div className="flex items-center gap-1">
                  <LinkIcon className="w-3 h-3 text-primary" />
                  <span>Links to other notes ({activeNote.outgoingLinks.length}):</span>
                  {activeNote.outgoingLinks.map((target) => (
                    <button
                      key={target}
                      type="button"
                      onClick={() => openNoteId(target)}
                      className="text-primary hover:underline font-mono text-2xs"
                    >
                      [[{target}]]
                    </button>
                  ))}
                </div>
              </div>

              {/* Textarea or Preview */}
              <div className="flex-1 overflow-y-auto p-4 font-mono text-sm leading-relaxed">
                {editorPreview === "edit" ? (
                  <textarea
                    value={activeNote.content}
                    onChange={(e) => notebook.edit(activeNote.path, e.target.value)}
                    placeholder="Type your note. Use [[Note Title]] to link to another note. Use #tags to group notes."
                    className="w-full h-full bg-transparent text-foreground resize-none focus:outline-none placeholder:text-muted-foreground font-sans text-sm leading-relaxed"
                  />
                ) : (
                  <div className="max-w-none text-foreground font-sans leading-relaxed">
                    <div className="whitespace-pre-wrap">{activeNote.content}</div>
                  </div>
                )}
              </div>

              {/* Backlinks Pane at Bottom */}
              <div className="p-3 border-t border-border bg-muted/20">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground mb-2">
                  <LinkIcon className="w-3.5 h-3.5 text-primary" />
                  <span>Notes that link here ({activeBacklinks.length})</span>
                </div>
                {activeBacklinks.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {activeBacklinks.map((link) => (
                      <button
                        key={link.sourceId}
                        type="button"
                        onClick={() => openNoteId(link.sourceId)}
                        className="flex items-center gap-1 px-2 py-1 rounded bg-muted/60 hover:bg-accent border border-border hover:border-primary/50 text-xs text-foreground transition"
                      >
                        <ArrowRight className="w-3 h-3 text-primary" />
                        <span>{link.title}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground/70 italic">
                    No notes link to this note yet. Add [[this note title]] in another note to link
                    it.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-muted-foreground border-r border-border bg-background">
              <FileText className="w-10 h-10 mb-3 opacity-30 text-muted-foreground" />
              <h3 className="font-medium text-sm text-foreground">No note selected</h3>
              <p className="mt-1 text-xs max-w-xs text-muted-foreground">
                Select a note from the sidebar or create a new note to start writing.
              </p>
              <button
                type="button"
                onClick={handleCreateNote}
                className="mt-4 px-3 py-1.5 text-xs bg-primary text-primary-foreground rounded hover:bg-primary/90 transition flex items-center gap-1.5 font-medium"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create note</span>
              </button>
            </div>
          ))}

        {/* 3D Knowledge Graph (visible in graph or split mode) */}
        {(viewMode === "graph" || viewMode === "split") && (
          <div className="flex-1 relative h-full">
            <LeonidasKnowledgeGraph3D
              graphData={graphData}
              selectedNodeId={activeNote?.id ?? null}
              onSelectNode={(nodeId) => {
                const cleanId = nodeId.startsWith("tag:") ? nodeId.replace("tag:", "") : nodeId;
                openNoteId(cleanId);
              }}
            />
          </div>
        )}
      </div>
      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this note?</AlertDialogTitle>
            <AlertDialogDescription>
              {`"${deleting?.title ?? ""}" moves to the .trash folder inside .leonidas/vault.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>Cancel</AlertDialogClose>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleting) void notebook.remove(deleting.path);
                setDeleting(null);
              }}
            >
              Delete note
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </div>
  );
}
