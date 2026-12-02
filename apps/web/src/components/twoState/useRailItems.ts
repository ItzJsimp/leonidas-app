import * as Schema from "effect/Schema";
import { useEffect } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import {
  EMPTY_SETUP_STATE,
  SETUP_STATE_STORAGE_KEY,
  SetupStateSchema,
} from "~/onboarding/setupState.logic";
import { useActiveAiosWorkspace } from "~/components/workspace/useActiveAiosWorkspace";
import { usePrimaryEnvironment } from "~/state/environments";

import { pinnableItems, railItems } from "./railItems";
import { useChatPanelPins } from "./useChatPanelPins";
import { useRailShowAnyway } from "./useRailShowAnyway";

const RAIL_SCRIBE_KEY = "t3code:rail-scribe";

/**
 * The rail and the chat panel read the same tabs. The rail always shows every tab: a pin only adds
 * the tab to the chat panel, which shows on the Chat page alone.
 */
export function useRailItems() {
  const { active } = useActiveAiosWorkspace();
  const [setup] = useLocalStorage(SETUP_STATE_STORAGE_KEY, EMPTY_SETUP_STATE, SetupStateSchema);
  const { shown: showAnyway } = useRailShowAnyway(active?.id);
  const { pins, toggle } = useChatPanelPins();
  const os = usePrimaryEnvironment()?.serverConfig?.environment.platform.os;
  // The server config arrives after the first paint. Until then the rail uses the answer from the
  // last visit, so Scribe and Meetings do not appear late and push the tabs below them down.
  const [lastScribe, setLastScribe] = useLocalStorage(RAIL_SCRIBE_KEY, false, Schema.Boolean);
  const scribe = os === undefined ? lastScribe : os === "windows";
  useEffect(() => {
    if (os !== undefined && scribe !== lastScribe) setLastScribe(scribe);
  }, [os, scribe, lastScribe, setLastScribe]);
  const input = {
    business: active?.type === "business",
    trading: active?.type === "trading",
    builder: setup.coder === true,
    showAnyway,
    scribe,
    pinned: pins,
  };
  return { ...railItems(input), pinnable: pinnableItems(input), togglePin: toggle };
}
