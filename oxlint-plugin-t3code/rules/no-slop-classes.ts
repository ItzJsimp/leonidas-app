import { defineRule } from "@oxlint/plugins";

// Class names that mark a generated-looking interface. DESIGN.md, "Slop check", holds the reasons.
const VARIANT = String.raw`(?:^|\s)(?:[^\s"]+:)?`;
const END = String.raw`(?=\s|$)`;
const SIGNS: readonly (readonly [RegExp, string])[] = [
  [
    new RegExp(`${VARIANT}transition-all${END}`, "u"),
    "Name what moves, such as transition-colors.",
  ],
  [new RegExp(`${VARIANT}bg-clip-text${END}`, "u"), "Use a solid text color."],
  [
    new RegExp(`${VARIANT}(?:from|via|to)-(?:purple|violet|indigo|fuchsia|pink)-\\d`, "u"),
    "Use one neutral surface token.",
  ],
  [
    /(?:^|\s)(?:[^\s"]+:)?hover:scale-1(?:0[1-9]|[1-9]\d)(?=\s|$)/u,
    "Change color on hover, not size.",
  ],
  [new RegExp(`${VARIANT}font-(?:bold|extrabold|black)${END}`, "u"), "Stop at font-semibold."],
];
const UPPERCASE = new RegExp(`${VARIANT}uppercase${END}`, "u");
const WIDE_TRACKING = new RegExp(
  `${VARIANT}tracking-(?:wide|wider|widest|\\[0?\\.\\d+em\\])${END}`,
  "u",
);

function messageFor(value: string): string | undefined {
  const fix =
    UPPERCASE.test(value) && WIDE_TRACKING.test(value)
      ? "Write the label in sentence case with normal tracking."
      : SIGNS.find(([pattern]) => pattern.test(value))?.[1];
  return fix && `This class looks AI-generated. ${fix} See DESIGN.md, "Slop check".`;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Disallow class names that make a screen look AI-generated." },
  },
  create(context) {
    return {
      Literal(node) {
        const message = typeof node.value === "string" ? messageFor(node.value) : undefined;
        if (message) context.report({ node, message });
      },
      TemplateElement(node) {
        const message = messageFor(node.value.raw);
        if (message) context.report({ node, message });
      },
    };
  },
});
