import { renderToStaticMarkup } from "react-dom/server";
import { ProviderDriverKind } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { ComposerCommandMenu, composerSuggestionOptionId } from "./ComposerCommandMenu";

describe("composerSuggestionOptionId", () => {
  it("keeps whitespace, escape-like paths, and malformed UTF-16 distinct", () => {
    const paths = [
      "docs/my file.md",
      "docs/my_file.md",
      "docs/my%20file.md",
      "docs/my\tfile.md",
      "docs/\ud800.md",
      "docs/\ud801.md",
      "docs/\udc00.md",
      "docs/\ufffd.md",
      "docs/\\ud800.md",
      "docs/\ud83d\ude80.md",
    ];
    const ids = paths.map((path) => composerSuggestionOptionId("suggestions", `path:file:${path}`));

    expect(new Set(ids).size).toBe(paths.length);
    for (const id of ids) expect(id).not.toMatch(/\s|[\ud800-\udfff]/u);
    expect(composerSuggestionOptionId("other-composer", paths[0]!)).not.toBe(
      composerSuggestionOptionId("suggestions", paths[0]!),
    );
  });
});

describe("ComposerCommandMenu", () => {
  it("renders slash commands with their descriptions", () => {
    const markup = renderToStaticMarkup(
      <ComposerCommandMenu
        listId="test-suggestions"
        items={[
          {
            id: "slash:model",
            type: "slash-command",
            command: "model",
            label: "/model",
            description: "Switch response model for this thread",
          },
        ]}
        resolvedTheme="dark"
        isLoading={false}
        triggerKind="slash-command"
        activeItemId="slash:model"
        onHighlightedItemChange={() => {}}
        onSelect={() => {}}
      />,
    );

    expect(markup).toContain("/model");
    expect(markup).toContain("Switch response model for this thread");
  });

  it("shows no source badge for a plain skill", () => {
    const markup = renderToStaticMarkup(
      <ComposerCommandMenu
        listId="test-suggestions"
        items={[
          {
            id: "skill:codex:browser",
            type: "skill",
            provider: ProviderDriverKind.make("codex"),
            skill: {
              name: "browser",
              path: "/Users/maria/.codex/plugins/browser/skills/browser/SKILL.md",
              scope: "user",
              enabled: true,
            },
            label: "Browser",
            description: "Open and control the in-app browser",
          },
        ]}
        resolvedTheme="dark"
        isLoading={false}
        triggerKind="skill"
        activeItemId="skill:codex:browser"
        onHighlightedItemChange={() => {}}
        onSelect={() => {}}
      />,
    );

    expect(markup).toContain("browser");
    expect(markup).not.toContain('data-slot="badge"');
    expect(markup).toContain("Open and control the in-app browser");
  });

  it("shows the Project badge only when a project skill replaces a core skill", () => {
    const render = (extra: { job?: string }) =>
      renderToStaticMarkup(
        <ComposerCommandMenu
          listId="test-suggestions"
          items={[
            {
              id: "skill:codex:to-spec",
              type: "skill",
              provider: ProviderDriverKind.make("codex"),
              skill: {
                name: "to-spec",
                path: "/repo/.agents/skills/to-spec/SKILL.md",
                scope: "repo",
                enabled: true,
                ...extra,
              },
              label: "to-spec",
              description: "Write the spec",
            },
          ]}
          resolvedTheme="dark"
          isLoading={false}
          triggerKind="skill"
          activeItemId="skill:codex:to-spec"
          onHighlightedItemChange={() => {}}
          onSelect={() => {}}
        />,
      );

    expect(render({ job: "plan" })).toContain(">Project</span>");
    expect(render({})).not.toContain('data-slot="badge"');
  });

  it("shows a slash skill with its prefix and no source badge", () => {
    const markup = renderToStaticMarkup(
      <ComposerCommandMenu
        listId="test-suggestions"
        items={[
          {
            id: "skill:codex:ask-matt",
            type: "skill",
            provider: ProviderDriverKind.make("codex"),
            skill: {
              name: "ask-matt",
              displayName: "Ask Matt",
              path: "/skills/ask-matt/SKILL.md",
              scope: "repo",
              enabled: true,
            },
            label: "/skill:ask-matt",
            description: "Find the right skill or workflow",
          },
        ]}
        resolvedTheme="dark"
        isLoading={false}
        triggerKind="slash-command"
        activeItemId="skill:codex:ask-matt"
        onHighlightedItemChange={() => {}}
        onSelect={() => {}}
      />,
    );

    expect(markup).toContain('<span class="text-secondary-label">/skill:</span>Ask Matt');
    expect(markup).not.toContain('data-slot="badge"');
    expect(markup).toContain("Find the right skill or workflow");
  });

  describe("skill footer", () => {
    const skillItem = {
      id: "skill:codex:to-spec",
      type: "skill" as const,
      provider: ProviderDriverKind.make("codex"),
      skill: { name: "to-spec", path: "/s/to-spec/SKILL.md", scope: "system", enabled: true },
      label: "to-spec",
      description: "Write the spec",
    };
    const render = (skillFooter?: { searching: boolean; starred: string[] }) =>
      renderToStaticMarkup(
        <ComposerCommandMenu
          listId="test-suggestions"
          items={[skillItem]}
          resolvedTheme="dark"
          isLoading={false}
          triggerKind="skill"
          activeItemId={skillItem.id}
          onHighlightedItemChange={() => {}}
          onSelect={() => {}}
          {...(skillFooter
            ? {
                skillFooter: {
                  view: "flow" as const,
                  onViewChange: () => {},
                  onToggleStar: () => {},
                  ...skillFooter,
                },
              }
            : {})}
        />,
      );

    it("shows the view button, key hints and a star on each skill row", () => {
      const markup = render({ searching: false, starred: ["to-spec"] });
      expect(markup).toContain("By flow");
      expect(markup).toContain("Alt S Star");
      expect(markup).toContain('aria-label="Unstar to-spec"');
    });

    it("hides the view button while the user types", () => {
      const markup = render({ searching: true, starred: [] });
      expect(markup).not.toContain("By flow");
      expect(markup).toContain("Alt S Star");
    });

    it("adds nothing when the footer is not turned on", () => {
      const markup = render();
      expect(markup).not.toContain("Alt S Star");
      expect(markup).not.toContain('aria-label="Star to-spec"');
    });
  });
});
