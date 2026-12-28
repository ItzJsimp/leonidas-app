/** `metadata.job` ids in menu order, with their group names. Build leads: it is the main flow. */
export const SKILL_JOBS: ReadonlyArray<readonly [id: string, label: string]> = [
  ["build", "Build"],
  ["write", "Write"],
  ["plan", "Plan"],
  ["ask", "Ask and learn"],
  ["life", "Life"],
  ["business", "Business"],
  ["leonidas", "Leonidas"],
];

/** A skill folder name: lowercase words joined by hyphens, as every engine expects. */
const SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;

export interface SkillFields {
  readonly name: string;
  /** What it does, in one sentence. */
  readonly does: string;
  /** When an engine should load it. With `does`, it is the one line an engine reads to pick it. */
  readonly useWhen: string;
  readonly job: string;
  readonly steps: ReadonlyArray<string>;
}

/** A folder name from free text: "Weekly Review!" becomes "weekly-review". */
export function toSkillName(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/, "");
}

/** Why the fields cannot become a skill, or null when they can. */
export function skillFieldsProblem(fields: SkillFields): string | null {
  if (!SKILL_NAME_PATTERN.test(fields.name)) {
    return "Use 3 to 64 lowercase letters, digits and hyphens for the name.";
  }
  if (!fields.does.trim()) return "Say what the skill does.";
  if (!fields.useWhen.trim()) return "Say when to use the skill.";
  if (skillDescription(fields).length > 1024) return "Keep what it does and when to use it short.";
  if (!SKILL_JOBS.some(([id]) => id === fields.job)) return "Pick a job for the skill.";
  if (!fields.steps.some((step) => step.trim())) return "Add at least one step.";
  return null;
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** "Reviews the week." and "the user says review my week" become one description line. */
export function skillDescription(fields: Pick<SkillFields, "does" | "useWhen">): string {
  const does = oneLine(fields.does).replace(/[.!]*$/, ".");
  const when = oneLine(fields.useWhen)
    .replace(/^use (it )?when\s+/i, "")
    .replace(/[.!]*$/, ".");
  // "Use when The user" reads wrong; keep a capital only for a name like "Friday".
  const lead = /^(The|A|An|You|Your|When|If)\b/.test(when)
    ? when.charAt(0).toLowerCase() + when.slice(1)
    : when;
  return `${does} Use when ${lead}`;
}

/** The SKILL.md text: frontmatter every engine reads, a title, then the steps as a numbered list. */
export function skillMarkdown(fields: SkillFields): string {
  const title = fields.name
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
  const steps = fields.steps.map(oneLine).filter(Boolean);
  return [
    "---",
    `name: ${fields.name}`,
    `description: ${JSON.stringify(skillDescription(fields))}`,
    "metadata:",
    `  job: ${fields.job}`,
    "---",
    "",
    `# ${title}`,
    "",
    ...steps.map((step, index) => `${index + 1}. ${step}`),
    "",
  ].join("\n");
}
