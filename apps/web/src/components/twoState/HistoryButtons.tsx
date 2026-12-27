import { useAtomValue } from "@effect/atom-react";
import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

import { Button } from "~/components/ui/button";
import { shortcutLabelForCommand } from "~/keybindings";
import { primaryServerKeybindingsAtom } from "~/state/server";

import { Tip } from "./Tip";

function subscribe(onChange: () => void) {
  // An older browser has no Navigation API. Its buttons stay on, like the shortcuts.
  const { navigation } = window as Partial<Pick<Window, "navigation">>;
  navigation?.addEventListener("currententrychange", onChange);
  return () => navigation?.removeEventListener("currententrychange", onChange);
}
const canGo = (edge: "canGoBack" | "canGoForward") => () =>
  (window as Partial<Pick<Window, "navigation">>).navigation?.[edge] ?? true;
const canGoBack = canGo("canGoBack");
const canGoForward = canGo("canGoForward");

/** Back and forward through the places the user opened, like in a browser. */
export function HistoryButtons() {
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const back = useSyncExternalStore(subscribe, canGoBack);
  const forward = useSyncExternalStore(subscribe, canGoForward);
  const button = (
    label: string,
    command: "navigation.back" | "navigation.forward",
    enabled: boolean,
  ) => {
    const shortcut = shortcutLabelForCommand(keybindings, command);
    const isBack = command === "navigation.back";
    return (
      <Tip text={shortcut ? `${label} (${shortcut})` : label}>
        <Button
          variant="ghost-muted"
          size="icon"
          aria-label={label}
          disabled={!enabled}
          className="[-webkit-app-region:no-drag]"
          onClick={() => (isBack ? window.history.back() : window.history.forward())}
        >
          {isBack ? <ArrowLeftIcon aria-hidden /> : <ArrowRightIcon aria-hidden />}
        </Button>
      </Tip>
    );
  };
  return (
    <>
      {button("Back", "navigation.back", back)}
      {button("Forward", "navigation.forward", forward)}
    </>
  );
}
