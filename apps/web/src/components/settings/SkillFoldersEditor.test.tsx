import type { ServerProviderSkill, SkillFolderPrefs } from "@t3tools/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { SkillFoldersEditor } from "./SkillFoldersEditor";

const skills = ["zeta", "alpha", "zeta"].map(
  (name) => ({ name, path: `/s/${name}/SKILL.md`, enabled: true }) as ServerProviderSkill,
);
const render = (prefs: SkillFolderPrefs, aiosRoot?: string) =>
  renderToStaticMarkup(
    <SkillFoldersEditor
      prefs={prefs}
      availableSkills={skills}
      aiosRoot={aiosRoot ?? null}
      onChange={() => {}}
    />,
  );

describe("SkillFoldersEditor", () => {
  it("explains the empty state and asks for an AIOS folder to mirror", () => {
    const html = render({ folders: [] });
    expect(html).toContain("No folders yet");
    expect(html).toContain("Set an AIOS folder");
  });

  it("lists each folder with its skills and sorted, unique suggestions", () => {
    const html = render(
      {
        folders: [
          { id: "a", name: "Audits", skills: ["alpha"] },
          { id: "b", name: "Empty one", skills: [] },
        ],
      },
      "D:/aios",
    );
    expect(html).toContain('aria-label="Remove alpha from Audits"');
    expect(html).toContain(">Empty<");
    expect(html).toContain("mirror to");
    expect(html.match(/<option value="zeta">/g)).toHaveLength(2); // one datalist per folder
    expect(html.indexOf('value="alpha"')).toBeLessThan(html.indexOf('value="zeta"'));
  });
});
