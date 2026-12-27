import * as Schema from "effect/Schema";
import { useEffect } from "react";

import { useLocalStorage } from "~/hooks/useLocalStorage";
import { useUpdatePrimarySettings } from "~/hooks/useSettings";
import { usePrimaryEnvironment } from "~/state/environments";

import { columnTabs, DEFAULT_COLUMN_PINS } from "./railItems";
import { useRailItems } from "./useRailItems";

const LAST_PINS_KEY = "t3code:column-pins";
const PinsSchema = Schema.Array(Schema.String);

/** The tabs of the main column. The computer keeps the pins, so a phone shows the same ones. */
export function useColumnTabs() {
  const { main } = useRailItems();
  const settings = usePrimaryEnvironment()?.serverConfig?.settings;
  // The settings arrive after the first paint. Until then the pins of the last visit hold, so no
  // row appears late and pushes the projects down.
  const [last, setLast] = useLocalStorage(LAST_PINS_KEY, DEFAULT_COLUMN_PINS, PinsSchema);
  const pins = settings === undefined ? last : (settings.pinnedTabs ?? DEFAULT_COLUMN_PINS);
  useEffect(() => {
    if (pins.join() !== last.join()) setLast(pins);
  }, [pins, last, setLast]);
  const update = useUpdatePrimarySettings();
  const { pinned, more } = columnTabs(main, pins);
  // A pin of another workspace's tab is not on screen here, so it must survive this change.
  const togglePin = (id: string, on: boolean) =>
    update({ pinnedTabs: on ? [...pins, id] : pins.filter((pin) => pin !== id) });
  return { tabs: main.filter((item) => item.id !== "chat"), pinned, more, togglePin };
}
