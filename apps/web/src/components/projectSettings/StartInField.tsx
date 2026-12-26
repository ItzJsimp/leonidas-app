import { useState } from "react";

import type { SidebarProjectGroupMember } from "~/sidebarProjectGrouping";
import { filesystemEnvironment, useFilesystemReadAccess } from "~/state/filesystem";
import { useEnvironmentQuery } from "~/state/query";

import {
  Autocomplete,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
  AutocompletePopup,
} from "../ui/autocomplete";
import { folderChoices, startInListing } from "./projectSettings.logic";

/** The child folder that new chats begin in. Empty means the project's folder itself. */
export function StartInField(props: {
  readonly id: string;
  readonly member: SidebarProjectGroupMember;
  readonly disabled: boolean;
  readonly onChange: (startIn: string | null) => Promise<void>;
}) {
  const { member } = props;
  const saved = member.startIn ?? "";
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const value = draft ?? saved;
  // The saved folder is not a search, so an untouched field lists every choice.
  const listing = startInListing(member.workspaceRoot, draft ?? "");
  const canRead = useFilesystemReadAccess(member.environmentId).canReadFiles;
  const folders = useEnvironmentQuery(
    (open || draft !== null) && canRead
      ? filesystemEnvironment.browse({
          environmentId: member.environmentId,
          input: { partialPath: listing.path },
        })
      : null,
  );
  const choices = (folders.data?.entries ?? [])
    .filter((entry) => entry.name.toLowerCase().includes(listing.leaf))
    .map((entry) => `${listing.parent}${entry.name}`);

  const folderName = folderChoices([member.workspaceRoot])[0]?.label;

  const save = async (next: string, listed = false) => {
    const startIn = next.trim();
    setOpen(false);
    // Without a listing, the server decides.
    if (!listed && listing.leaf !== "" && (folders.data || folders.error) && startIn !== saved) {
      const exists = folders.data?.entries.some(
        (entry) => entry.name.toLowerCase() === listing.leaf.trim(),
      );
      if (!exists) {
        setUnknown(true);
        return;
      }
    }
    if (startIn !== saved) {
      setDraft(startIn);
      await props.onChange(startIn || null);
    }
    setDraft(null);
  };

  return (
    <div className="min-w-0 flex-1">
      <Autocomplete
        items={choices}
        filter={null}
        open={open && choices.length > 0}
        onOpenChange={setOpen}
        openOnInputClick
        value={value}
        onValueChange={(next, details) => {
          setUnknown(false);
          if (details.reason === "item-press") void save(next, true);
          else setDraft(next);
        }}
      >
        <AutocompleteInput
          id={props.id}
          disabled={props.disabled}
          placeholder={folderName}
          aria-invalid={unknown || undefined}
          aria-describedby={unknown ? `${props.id}-error` : undefined}
          spellCheck={false}
          onBlur={() => {
            if (draft !== null) void save(draft);
          }}
          onKeyDown={(event) => {
            // With a row highlighted, Enter picks that row.
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            if (!event.currentTarget.getAttribute("aria-activedescendant"))
              event.currentTarget.blur();
          }}
        />
        <AutocompletePopup>
          <AutocompleteList>
            {(choice: string) => (
              <AutocompleteItem key={choice} value={choice}>
                <span className="truncate">{choice}</span>
              </AutocompleteItem>
            )}
          </AutocompleteList>
        </AutocompletePopup>
      </Autocomplete>
      {unknown ? (
        <p id={`${props.id}-error`} role="alert" className="mt-1.5 text-sm text-destructive">
          {folderName} has no folder with this name
        </p>
      ) : null}
    </div>
  );
}
