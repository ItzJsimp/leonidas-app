import {
  type ClientSettings,
  ClientSettingsPatch,
  DEFAULT_CLIENT_SETTINGS,
  ServerSettings,
} from "@t3tools/contracts/settings";
import * as Struct from "effect/Struct";
import { describe, expect, it } from "vite-plus/test";

import { deviceDefaultsRestore, deviceRowDefaults, isDeviceRowChanged } from "./settingDefinitions";

const withChanges = (changes: Partial<ClientSettings>): ClientSettings => ({
  ...DEFAULT_CLIENT_SETTINGS,
  ...changes,
});

describe("deviceDefaultsRestore", () => {
  it("has nothing to do on the defaults, also when an equal value is another object", () => {
    const settings = withChanges({
      browserDefaultViewport: { ...DEFAULT_CLIENT_SETTINGS.browserDefaultViewport },
    });
    expect(deviceDefaultsRestore(settings)).toEqual({ titles: [], patch: {} });
  });

  it("writes every setting it names, and names settings that share a row once", () => {
    const { titles, patch } = deviceDefaultsRestore(
      withChanges({
        fontSizeInterface: 18,
        fontFamilySans: "Inter",
        notificationQuietHoursEnabled: true,
        notificationQuietHoursStart: "21:00",
        notificationVolume: 40,
        browserCustomSearchUrl: "https://search.example/?q=%s",
        pullRequestLinksOpenInApp: false,
      }),
    );
    expect(titles).toEqual([
      "Interface font",
      "Quiet hours",
      "Notification volume",
      "Search engine",
      "Open pull requests in Leonidas",
    ]);
    expect(patch).toEqual({
      fontSizeInterface: DEFAULT_CLIENT_SETTINGS.fontSizeInterface,
      fontFamilySans: "",
      notificationQuietHoursEnabled: false,
      notificationQuietHoursStart: "22:00",
      notificationVolume: 100,
      browserCustomSearchUrl: "",
      pullRequestLinksOpenInApp: true,
    });
  });

  it("keeps the things the user made", () => {
    const settings = withChanges({
      greetingName: "Ada",
      detailsPanelSectionOrder: ["subagents"],
      loadBalancingWeights: { computer: 2 },
      onboardingCompletedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(deviceDefaultsRestore(settings)).toEqual({ titles: [], patch: {} });
  });

  it("writes no computer setting", () => {
    // `favorites` and `providerModelPreferences` have the same name on both sides and are kept.
    const changedEverywhere = Object.fromEntries(
      Object.keys(DEFAULT_CLIENT_SETTINGS).map((key) => [key, Symbol(key)]),
    ) as unknown as ClientSettings;
    const written = Object.keys(deviceDefaultsRestore(changedEverywhere).patch);
    const computerKeys = new Set<string>(Struct.keys(ServerSettings.fields));
    expect(written.filter((key) => computerKeys.has(key))).toEqual([]);
    // Each key must also be one that a client save accepts.
    const accepted = new Set<string>(Struct.keys(ClientSettingsPatch.fields));
    expect(written.filter((key) => !accepted.has(key))).toEqual([]);
  });
});

describe("a settings row", () => {
  it("resets every setting it shows, and only when one changed", () => {
    expect(isDeviceRowChanged("calm-motion", DEFAULT_CLIENT_SETTINGS)).toBe(false);
    expect(isDeviceRowChanged("calm-motion", withChanges({ calmMotion: true }))).toBe(true);
    expect(deviceRowDefaults("calm-motion")).toEqual({
      calmMotion: false,
      panelAnimationDurationMs: DEFAULT_CLIENT_SETTINGS.panelAnimationDurationMs,
    });
  });

  it("has no reset when it shows no device setting, or something the user made", () => {
    const settings = withChanges({ chatWidth: "full", greetingName: "Ada" });
    expect(isDeviceRowChanged("greeting-name", settings)).toBe(false);
    expect(isDeviceRowChanged(undefined, settings)).toBe(false);
  });
});
