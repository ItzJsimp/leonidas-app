import { DEFAULT_CLIENT_SETTINGS } from "@t3tools/contracts/settings";
import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { __setClientSettingsForTests } from "../../hooks/clientSettingsPersistence";
import { SettingsRow } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";

vi.mock(import("@tanstack/react-router"), async (original) => ({
  ...(await original()),
  useLocation: ((options?: { select?: (location: unknown) => unknown }) =>
    options?.select?.({ hash: "", pathname: "/settings/general", state: {} }) ?? "") as never,
  useNavigate: (() => vi.fn()) as never,
}));

it("a row that shows a changed device setting gets a reset for all of its settings", async () => {
  __setClientSettingsForTests({
    ...DEFAULT_CLIENT_SETTINGS,
    notificationQuietHoursEnabled: true,
    chatWidth: "full",
  });
  const save = vi.fn();
  const screen = await render(
    <>
      <SettingsRow {...searchableSetting("notification-quiet-hours")} onResetSetting={save} />
      <SettingsRow {...searchableSetting("notification-volume")} />
      <SettingsRow {...searchableSetting("chat-width")} resetAction={null} />
    </>,
  );

  const resets = screen.getByRole("button", { name: /^Reset / });
  await expect.element(resets).toHaveAccessibleName("Reset quiet hours to default");
  await userEvent.click(resets);
  expect(save).toHaveBeenCalledExactlyOnceWith({
    notificationQuietHoursEnabled: false,
    notificationQuietHoursStart: "22:00",
    notificationQuietHoursEnd: "07:00",
  });
});
