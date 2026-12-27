import { useEffect, useRef } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";

import { useDesktopUpdateState, useUpdateDetailsStore } from "../../state/desktopUpdate";
import { type AppliedNotes, noteAppliedChanges } from "./localBuild.logic";
import { NoticeBar } from "./UpdatedNoticeBar";

interface LocalUpdated extends AppliedNotes {
  /** The build that waited when this window last looked. */
  readonly readySha: string | null;
  /** The release under the local build. A new one has its own "Updated to" bar. */
  readonly version: string | null;
  readonly open: boolean;
}

/** Kept on this device, so the notes survive the reload or restart that applies the build. */
export const useLocalUpdatedStore = create<LocalUpdated>()(
  persist(
    (): LocalUpdated => ({
      seenIds: null,
      seenNotes: [],
      unread: [],
      readySha: null,
      version: null,
      open: false,
    }),
    { name: "leonidas-local-build-applied" },
  ),
);

/**
 * The "Updated to" bar of a public release, for a local build that applied (opt-in dev feature).
 * Builds that apply before the person opens or closes it add their notes.
 */
export function LocalUpdatedBar() {
  const state = useDesktopUpdateState();
  const showDetails = useUpdateDetailsStore((store) => store.show);
  const firstNote = useLocalUpdatedStore((store) => store.unread[0]);
  const open = useLocalUpdatedStore((store) => store.open);
  const loadedRef = useRef(false);
  const build = state?.localBuild;
  const readySha = state?.localUpdateSha ?? null;
  const version = state?.currentVersion ?? null;

  useEffect(() => {
    if (build === undefined) return;
    const known = useLocalUpdatedStore.getState();
    // The build that waited before this window loaded. Gone now means that it applied.
    const waitedSha = loadedRef.current ? null : known.readySha;
    loadedRef.current = true;
    // What's new keeps the last notes after the bar closed. The next build starts a new list.
    const base = known.open ? known : { ...known, unread: [] };
    const next = noteAppliedChanges(base, build);
    const applied =
      next.unread.length > base.unread.length || (waitedSha !== null && waitedSha !== readySha);
    const released = known.version !== null && known.version !== version;
    if (next === base && !applied && !released && known.readySha === readySha) return;
    useLocalUpdatedStore.setState({
      ...next,
      unread: applied || released ? next.unread : known.unread,
      readySha,
      version,
      open: !released && (applied || known.open),
    });
  }, [build, readySha, version]);

  if (build === undefined || state === null || !open) return null;
  const close = () => useLocalUpdatedStore.setState({ open: false });
  return (
    <NoticeBar
      title="Local build updated"
      note={firstNote ?? "Internal changes only."}
      onShow={() => {
        showDetails({ since: null, through: state.currentVersion });
        close();
      }}
      onClose={close}
    />
  );
}
