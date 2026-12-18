/** The pages that have ready-made starts. A small file, so the usage analytics can read it at startup. */
export const START_PAGES = [
  "today",
  "tasks",
  "projects",
  "memory",
  "skills",
  "agents",
  "images",
  "files",
  "mail",
  "scribe",
  "marketing",
  "content",
  "team",
  "accounts",
  "journal",
] as const;
export type StartPage = (typeof START_PAGES)[number];
