import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";
import { render } from "../../../test/render";

const state = vi.hoisted(() => ({ hash: "" }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => vi.fn(),
  useLocation: (options?: { select?: (location: unknown) => unknown }) => {
    const location = { hash: state.hash, pathname: "/settings/system", state: {} };
    return options?.select ? options.select(location) : location;
  },
}));
vi.mock("./SettingsScopeSentence", () => ({ SettingsScopeSentence: () => null }));

import { AdvancedSettings } from "./AdvancedSettings";
import { SettingsPageContainer, SettingsRow } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

function Page() {
  return (
    <SettingsPageContainer>
      <SettingsRow {...searchableSetting("time-format")} />
      {/* A panel with its own container, as the tabs nest them. */}
      <SettingsPageContainer>
        <AdvancedSettings ids={["background-activity"]}>
          <SettingsRow {...searchableSetting("background-activity")} />
        </AdvancedSettings>
        <AdvancedSettings ids={["voice-throttle"]}>
          <SettingsRow {...searchableSetting("voice-throttle")} />
        </AdvancedSettings>
      </SettingsPageContainer>
    </SettingsPageContainer>
  );
}

const open = (hash = "") => {
  state.hash = hash;
  return render(<Page />);
};
const FOLD = '[data-slot="collapsible-trigger"]';

it("keeps advanced rows folded until the user opens their section, in one scrolling page", async () => {
  await using screen = await open();
  expect(screen.container.querySelector("#background-activity")).toBeNull();
  expect(screen.container.querySelectorAll("[data-settings-page-scroll]")).toHaveLength(1);
  await userEvent.click(screen.container.querySelector(FOLD)!);
  await expect.poll(() => screen.container.querySelector("#background-activity")).not.toBeNull();
  expect(screen.container.querySelector("#voice-throttle")).toBeNull();
});

it("opens only the fold that holds the row a link points at", async () => {
  await using screen = await open("background-activity");
  await expect.poll(() => document.activeElement?.id).toBe("background-activity");
  expect(screen.container.querySelector("#voice-throttle")).toBeNull();
});

it("names a locked control and says why it is locked", async () => {
  await using screen = await render(
    <SettingsRow title="Helpers at once" serverScoped control={<button>3</button>} />,
  );
  const locked = screen.container.querySelector('[role="group"][aria-disabled="true"]');
  const labelId = locked?.getAttribute("aria-labelledby");
  expect(document.getElementById(labelId ?? "")?.textContent).toBe("Helpers at once");
  expect(locked?.getAttribute("aria-description")).toBeTruthy();
});
