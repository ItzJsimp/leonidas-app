import type { ServerProviderSkill } from "@t3tools/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { ComposerSkillsPanel } from "./ComposerSkillsPanel";

const skill = (name: string, extra: Partial<ServerProviderSkill> = {}): ServerProviderSkill => ({
  name,
  path: `/skills/${name}/SKILL.md`,
  scope: "system",
  enabled: true,
  description: `About ${name}`,
  ...extra,
});

const SKILLS = [
  skill("implement", { job: "build", flow: "build", userInvocationOnly: true }),
  skill("to-spec", { job: "plan", flow: "spec" }),
  skill("grilling", { job: "plan", flow: "sharpen" }),
  skill("my-own"),
];

const render = () =>
  renderToStaticMarkup(<ComposerSkillsPanel skills={SKILLS} onSelect={() => {}} />);

describe("ComposerSkillsPanel", () => {
  it("lists skills in job groups with counts and the Manual tag", () => {
    const markup = render();
    expect(markup).toMatch(/Build<\/span><span>1<\/span>/);
    expect(markup).toMatch(/Plan<\/span><span>2<\/span>/);
    expect(markup).toContain("Other");
    expect(markup).toContain(">Manual<");
    expect(markup).toContain("By job");
  });

  it("shows one row per skill, with a badge only on the skill that replaces a core one", () => {
    const skills = [...SKILLS, skill("review-two-axis", { job: "build", scope: "project" })];
    const markup = renderToStaticMarkup(
      <ComposerSkillsPanel skills={skills} onSelect={() => {}} />,
    );
    expect(markup.match(/role="option"/g)).toHaveLength(skills.length);
    expect(markup.match(/data-slot="badge"/g)).toHaveLength(1);
    expect(render()).not.toContain('data-slot="badge"');
  });

  it("hints the keys at the bottom as plain text", () => {
    const markup = render();
    expect(markup).toContain("Alt S Star");
    expect(markup).toContain("Enter Start");
  });
});
