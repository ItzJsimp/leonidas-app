import { expect, it } from "vite-plus/test";

import { appLogo } from "./appLogos";

it("matches the app names the engine reports", () => {
  expect(appLogo("Discord")?.title).toBe("Discord");
  expect(appLogo("Discord.exe")?.title).toBe("Discord");
  expect(appLogo("Google Chrome")?.title).toBe("Google Chrome");
  expect(appLogo("Microsoft Edge")?.title).toBe("Microsoft Edge");
  expect(appLogo("Apple Music")?.title).toBe("Apple Music");
});

it("gives no logo to an unknown app or a word that only contains a name", () => {
  expect(appLogo("Notepad")).toBeNull();
  expect(appLogo("Meeting Recorder")).toBeNull();
  expect(appLogo("Wedge Tool")).toBeNull();
});
