import { describe, expect, it } from "vite-plus/test";

import type { SidebarProjectSnapshot } from "~/sidebarProjectGrouping";

import { findShownProject, folderChoices, startInListing } from "./projectSettings.logic";

const group = (projectKey: string, ...ids: string[]) =>
  ({
    projectKey,
    memberProjects: ids.map((id) => ({ environmentId: "pc", id })),
  }) as unknown as SidebarProjectSnapshot;

describe("project settings", () => {
  it("follows a project to its new key, and prefers an exact key", () => {
    const groups = [group("new-folder", "site"), group("other", "trail")];
    expect(findShownProject(groups, "old-folder", ["pc:site"])?.projectKey).toBe("new-folder");
    expect(findShownProject(groups, "other", ["pc:site"])?.projectKey).toBe("other");
    expect(findShownProject(groups, "gone", [])).toBeNull();
  });

  it("lists each folder once and tells two folders with one name apart", () => {
    expect(
      folderChoices([
        "C:\\work\\Bakery",
        "c:\\work\\bakery\\",
        "D:\\old\\Bakery",
        "C:\\work\\Maps",
      ]),
    ).toEqual(
      [
        { path: "D:\\old\\Bakery", label: "old/Bakery" },
        { path: "C:\\work\\Bakery", label: "work/Bakery" },
        { path: "C:\\work\\Maps", label: "Maps" },
      ].sort((a, b) => a.label.localeCompare(b.label)),
    );
  });

  it("lists the folder that holds the typed name", () => {
    expect(startInListing("C:\\Bakery", "")).toEqual({
      parent: "",
      leaf: "",
      path: "C:\\Bakery\\",
    });
    expect(startInListing("C:\\Bakery", "website/Im")).toEqual({
      parent: "website/",
      leaf: "im",
      path: "C:\\Bakery\\website\\",
    });
    expect(startInListing("/srv/bakery/", "website").path).toBe("/srv/bakery/");
  });
});
