// Trial: does UI SDK's checkPattern report real faults on our widgets?
import { checkPattern, type Pattern } from "@ui-sdk/core/testing";
import { useState } from "react";
import { describe, it } from "vite-plus/test";

import { act, render } from "../../../test/render";
import { Switch } from "../ui/switch";
import { UnderlineTabs } from "../ui/underlineTabs";
import { AvatarPicker } from "./AvatarPicker";
import { AVATAR_IDS, avatarValue } from "./avatar.logic";

function Picker() {
  const [value, setValue] = useState(avatarValue(AVATAR_IDS[2]!));
  return <AvatarPicker value={value} onChange={setValue} />;
}

function Tabs() {
  const [selected, setSelected] = useState(0);
  return (
    <UnderlineTabs
      label="Sections"
      tabs={[{ label: "One" }, { label: "Two" }, { label: "Three" }]}
      selected={selected}
      onSelect={setSelected}
    >
      Panel
    </UnderlineTabs>
  );
}

function Toggle() {
  const [checked, setChecked] = useState(false);
  return <Switch aria-label="Enable" checked={checked} onCheckedChange={setChecked} />;
}

const CASES: ReadonlyArray<[string, Pattern, () => React.JSX.Element]> = [
  ["AvatarPicker (hand-built)", "radio-group", Picker],
  ["UnderlineTabs (hand-built)", "tabs", Tabs],
  ["Switch (Base UI)", "switch", Toggle],
];

describe("checkPattern trial", () => {
  for (const [name, pattern, Widget] of CASES) {
    it(name, async () => {
      await using screen = await render(<Widget />);
      const started = performance.now();
      let report = "PASS";
      try {
        await act(() => checkPattern(screen.container, pattern));
      } catch (error) {
        report = (error as Error).message;
      }
      console.log(`\n### ${name} (${Math.round(performance.now() - started)} ms)\n${report}`);
    });
  }
});
