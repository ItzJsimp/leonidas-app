import type { ServerProviderSkill } from "@t3tools/contracts";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";

import { SkillRowContent } from "./SkillRowContent";

const skill = (over: Partial<ServerProviderSkill> = {}) =>
  ({
    name: "grill-me",
    path: "/aios/.agents/skills/grill-me/SKILL.md",
    enabled: true,
    description: "Grill the user about a plan.",
    ...over,
  }) as ServerProviderSkill;

describe("SkillRowContent", () => {
  it("shows the display name, the prefix and the short description", () => {
    const html = renderToStaticMarkup(
      <SkillRowContent
        skill={skill({ displayName: "Grill me", shortDescription: "Stress-test a plan" })}
        namePrefix="/skill:"
      />,
    );
    expect(html).toContain("/skill:");
    expect(html).toContain("Grill me");
    expect(html).toContain("Stress-test a plan");
    expect(html).not.toContain("Grill the user");
  });

  it("tags a skill only the user starts as Manual", () => {
    expect(renderToStaticMarkup(<SkillRowContent skill={skill()} />)).not.toContain("Manual");
    expect(
      renderToStaticMarkup(<SkillRowContent skill={skill({ userInvocationOnly: true })} />),
    ).toContain("Manual");
  });

  it("shows the star only with a handler, and names its state", () => {
    expect(renderToStaticMarkup(<SkillRowContent skill={skill()} />)).not.toContain("Star");
    const starred = renderToStaticMarkup(
      <SkillRowContent skill={skill()} starred onToggleStar={() => {}} />,
    );
    expect(starred).toContain('aria-label="Unstar grill-me"');
    expect(starred).toContain('aria-pressed="true"');
  });
});
