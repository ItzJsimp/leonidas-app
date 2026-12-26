import { expect, it, vi } from "vite-plus/test";
import { render } from "../../../test/render";

const state = vi.hoisted(() => ({ hash: "", showAdvanced: false, setShowAdvanced: vi.fn() }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useNavigate: () => vi.fn(),
  useLocation: (options?: { select?: (location: unknown) => unknown }) => {
    const location = { hash: state.hash, pathname: "/settings/system", state: {} };
    return options?.select ? options.select(location) : location;
  },
}));
vi.mock("./useAdvancedSettingsSwitch", () => ({
  useAdvancedSettingsSwitch: () => ({
    available: true,
    showAdvanced: state.showAdvanced,
    setShowAdvanced: state.setShowAdvanced,
  }),
}));
vi.mock("./SettingsScopeSentence", () => ({ SettingsScopeSentence: () => null }));

import { AdvancedOnly, SettingsPageContainer, SettingsRow } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

function Page() {
  return (
    <SettingsPageContainer>
      <SettingsRow {...searchableSetting("time-format")} />
      {/* A panel with its own container, as the tabs nest them. */}
      <SettingsPageContainer>
        <SettingsRow {...searchableSetting("background-activity")} />
        <AdvancedOnly>
          <p>Tuning</p>
        </AdvancedOnly>
      </SettingsPageContainer>
    </SettingsPageContainer>
  );
}

function open(next: { hash?: string; showAdvanced?: boolean }) {
  state.hash = next.hash ?? "";
  state.showAdvanced = next.showAdvanced ?? false;
  state.setShowAdvanced.mockClear();
  return render(<Page />);
}

it("hides advanced rows while the switch is off", async () => {
  await using screen = await open({});
  expect(screen.container.textContent).toBe("Time format");
  expect(state.setShowAdvanced).not.toHaveBeenCalled();
});

it("shows them while the switch is on, in one scrolling page", async () => {
  await using screen = await open({ showAdvanced: true });
  expect(screen.container.textContent).toBe("Time formatBackground activityTuning");
  expect(screen.container.querySelectorAll("[data-settings-page-scroll]")).toHaveLength(1);
});

it("turns the switch on when a link points at a hidden row", async () => {
  await using _screen = await open({ hash: "background-activity" });
  expect(state.setShowAdvanced).toHaveBeenCalledExactlyOnceWith(true);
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
