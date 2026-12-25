import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useRouter } from "@tanstack/react-router";

import { RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY } from "~/rightPanelLayout";
import { selectActiveRightPanel, useRightPanelStore } from "~/rightPanelStore";
import {
  collectLeaves,
  findLeafByTarget,
  findNeighbor,
  MIN_PANE_WIDTH_PX,
  sameTarget,
  type SplitNode,
} from "~/splitLayout";
import { useSplitLayoutStore } from "~/splitLayoutStore";
import { readThreadShell } from "~/state/entities";
import { resolveThreadRouteTarget, type ThreadRouteTarget } from "~/threadRoutes";

import { SINGLE_PANE_ID } from "../split/SplitDropOverlay";
import { useSplitPane } from "../split/splitPaneContext";
import { readIsProjectChat } from "./useProjectChat";

const serverTarget = (threadRef: ScopedThreadRef): ThreadRouteTarget => ({
  kind: "server",
  threadRef,
});

/** The Project chat that started this helper, or null for any other chat. */
function helperProjectChat(
  shell: Pick<EnvironmentThreadShell, "environmentId" | "lineage"> | null,
): ScopedThreadRef | null {
  if (shell?.lineage.relationshipToParent !== "subagent") return null;
  const chat = scopeThreadRef(shell.environmentId, shell.lineage.rootThreadId);
  return readIsProjectChat(chat) ? chat : null;
}

function showsHelperOf(target: ThreadRouteTarget | null, chat: ScopedThreadRef): boolean {
  if (target?.kind !== "server") return false;
  const owner = helperProjectChat(readThreadShell(target.threadRef));
  return owner !== null && sameTarget(serverTarget(owner), serverTarget(chat));
}

const showsAnyHelperOf = (root: SplitNode | null, chat: ScopedThreadRef) =>
  root !== null && collectLeaves(root).some((leaf) => showsHelperOf(leaf.target, chat));

/**
 * Work panels closed to make room for a helper, with the user's panel choices at that moment.
 * ponytail: lost on a reload, after which the side panel button opens Work again.
 */
const makingRoom = new Map<string, { readonly chat: ScopedThreadRef; readonly revision: number }>();

function closeWorkPanel(chat: ScopedThreadRef) {
  const panels = useRightPanelStore.getState();
  if (selectActiveRightPanel(panels.byThreadKey, chat) !== "work") return;
  panels.close(chat);
  makingRoom.set(scopedThreadKey(chat), { chat, revision: panels.getUserActionRevision(chat) });
}

// However the helper leaves (closed, replaced, or the split view ended), Work comes back.
useSplitLayoutStore.subscribe(({ root }) => {
  for (const [key, { chat, revision }] of makingRoom) {
    if (showsAnyHelperOf(root, chat)) continue;
    makingRoom.delete(key);
    const panels = useRightPanelStore.getState();
    if (panels.getUserActionRevision(chat) === revision) panels.show(chat);
  }
});

/**
 * Gives a helper a pane beside its Project chat while that chat is on screen. The caller still
 * navigates to the helper; without a pane it opens over the whole view, as any chat does.
 */
function placeHelperBeside(helper: ScopedThreadRef, route: ThreadRouteTarget | null): void {
  const chat = helperProjectChat(readThreadShell(helper));
  if (chat === null) return;
  const layout = useSplitLayoutStore.getState();
  const { root } = layout;
  const base = serverTarget(chat);
  const target = serverTarget(helper);
  if (root === null) {
    if (!sameTarget(route, base) || !hasRoomBeside(SINGLE_PANE_ID)) return;
    layout.addPane({ base, edge: "right", target });
  } else {
    const chatPane = findLeafByTarget(root, base);
    if (chatPane === null || findLeafByTarget(root, target) !== null) return;
    // Only a helper of this chat gives up its pane; the user put any other chat there.
    const right = findNeighbor(root, chatPane.id, "right");
    if (right !== null && showsHelperOf(right.target, chat)) {
      layout.showInPane(right.id, target);
      return;
    }
    if (!hasRoomBeside(chatPane.id)) return;
    if (layout.addPane({ base, edge: "right", target, leafId: chatPane.id }) === null) return;
  }
  closeWorkPanel(chat);
}

function hasRoomBeside(leafId: string): boolean {
  if (window.matchMedia(RIGHT_PANEL_INLINE_LAYOUT_MEDIA_QUERY).matches) return false;
  const pane = document.querySelector(`[data-split-leaf="${CSS.escape(leafId)}"]`);
  return pane !== null && pane.getBoundingClientRect().width / 2 >= MIN_PANE_WIDTH_PX;
}

/** Call right before a navigation to `ref`. It does nothing for a chat that is not a helper. */
export function usePlaceHelperBeside(): (ref: ScopedThreadRef) => void {
  const router = useRouter();
  return (ref) =>
    placeHelperBeside(ref, resolveThreadRouteTarget(router.state.matches.at(-1)?.params ?? {}));
}

/** Tells which chats are on screen in another pane, from inside a pane of the split view. */
export function useIsInOtherPane(): (ref: ScopedThreadRef) => boolean {
  const { leafId } = useSplitPane();
  const root = useSplitLayoutStore((state) => (leafId === null ? null : state.root));
  return (ref) => root !== null && findLeafByTarget(root, serverTarget(ref)) !== null;
}
