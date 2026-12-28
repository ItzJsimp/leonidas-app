import { describe } from "@effect/vitest";

import { createOxlintRuleHarness } from "../test/utils.ts";

const rule = createOxlintRuleHarness("t3code/no-slop-classes", { filename: "fixture.tsx" });

describe("t3code/no-slop-classes", () => {
  rule.invalid("reports transition-all", `const el = <span className="rounded transition-all" />;`);
  rule.invalid(
    "reports a variant of transition-all",
    `const el = <span className="md:transition-all" />;`,
  );
  rule.invalid(
    "reports gradient text",
    `const el = <span className="bg-clip-text text-transparent" />;`,
  );
  rule.invalid(
    "reports a purple gradient",
    `const el = <span className="bg-linear-to-r from-violet-500 to-blue-500" />;`,
  );
  rule.invalid("reports growth on hover", `const el = <span className="hover:scale-105" />;`);
  rule.invalid("reports a 700 weight", `const el = <span className="text-xl font-bold" />;`);
  rule.invalid(
    "reports an uppercase tracked label",
    `const el = <span className="text-xs uppercase tracking-wide" />;`,
  );
  rule.valid(
    "allows named transitions",
    `const el = <span className="transition-colors hover:bg-accent" />;`,
  );
  rule.valid("allows press feedback", `const el = <span className="active:scale-98" />;`);
  rule.valid(
    "allows capital initials with no tracking",
    `const el = <span className="rounded-full uppercase" />;`,
  );
  rule.valid(
    "allows a code with wide tracking",
    `const el = <span className="font-mono tracking-widest" />;`,
  );
  rule.valid("allows weight 600", `const el = <span className="font-semibold" />;`);
});
