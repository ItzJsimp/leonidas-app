// @effect-diagnostics nodeBuiltinImport:off globalDate:off - synchronous node APIs, and one calendar check of a typed date.
/**
 * Custom task properties (ADR-0112). Each project owns a list of definitions, kept in one file
 * beside its cards. Values live in card frontmatter under keys that start with `x_`, so they never
 * collide with a built-in field.
 */
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import {
  TASK_PROPERTY_TYPES,
  type TaskBoardPropertySetInput,
  type TaskProperty,
  type TaskPropertyValue,
} from "@t3tools/contracts";

import { isRealPathInside, normalizeProjectSlug } from "./aiosCards.ts";

const DIR = NodePath.join(".leonidas", "properties");
const KEY = /^x_[a-z0-9_]{1,60}$/;
// Card frontmatter keeps options in inline lists, so these characters would break a value.
const OPTION = /^[^\s",[\]#](?:[^\r\n",[\]#]{0,78}[^\s",[\]#])?$/;
const MAX_PROPERTIES = 50;

const hasOptions = (type: TaskProperty["type"]) => type === "select" || type === "multi_select";

/** The name of a project's definition file. Cards with no project share `general`. */
function fileFor(root: string, slug: string): string {
  const safe = normalizeProjectSlug(slug);
  if (safe === null || !/^[a-z0-9][a-z0-9._-]{0,119}$/i.test(safe)) {
    throw new Error("This project cannot hold properties.");
  }
  return NodePath.join(root, DIR, `${safe.toLowerCase()}.json`);
}

function toProperty(value: unknown): TaskProperty | null {
  const item = value as Partial<Record<keyof TaskProperty, unknown>> | null;
  if (typeof item !== "object" || item === null) return null;
  const type = TASK_PROPERTY_TYPES.find((known) => known === item.type);
  if (!type || typeof item.key !== "string" || !KEY.test(item.key)) return null;
  if (typeof item.label !== "string" || !item.label.trim()) return null;
  const options = Array.isArray(item.options)
    ? item.options.filter((option): option is string => typeof option === "string")
    : [];
  return { key: item.key, label: item.label, type, ...(hasOptions(type) ? { options } : {}) };
}

/** Reads one file. A missing file is an empty list; a damaged one throws, so no write replaces it. */
function readStrict(file: string): TaskProperty[] {
  if (!NodeFS.existsSync(file)) return [];
  const parsed: unknown = JSON.parse(NodeFS.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  if (!Array.isArray(parsed)) throw new Error("not a list");
  return parsed.flatMap((item) => toProperty(item) ?? []);
}

/** One project's definitions. A damaged file reads as no properties. */
export function readProperties(root: string, slug: string): ReadonlyArray<TaskProperty> {
  try {
    return readStrict(fileFor(root, slug));
  } catch {
    return [];
  }
}

/** Every project's definitions, by project slug. */
export function readAllProperties(root: string): Record<string, ReadonlyArray<TaskProperty>> {
  let names: string[];
  try {
    names = NodeFS.readdirSync(NodePath.join(root, DIR)).filter((name) => name.endsWith(".json"));
  } catch {
    return {};
  }
  return Object.fromEntries(
    names.map((name) => {
      const slug = name.slice(0, -".json".length);
      return [slug, readProperties(root, slug)];
    }),
  );
}

/** A free card key for a new property, made from its label. */
function keyFor(label: string, taken: ReadonlySet<string>): string {
  const base = `x_${
    label
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+/, "")
      .slice(0, 50)
      .replace(/_+$/, "") || "property"
  }`;
  let key = base;
  for (let n = 2; taken.has(key); n++) key = `${base}_${n}`;
  return key;
}

/** True when a value fits the definition. */
function valueFits(property: TaskProperty, value: TaskPropertyValue): boolean {
  if (typeof value !== "string") {
    return (
      property.type === "multi_select" &&
      value.every((item) => property.options?.includes(item) === true)
    );
  }
  switch (property.type) {
    case "multi_select":
    case "select":
      return property.options?.includes(value) === true;
    case "checkbox":
      return value === "true" || value === "false";
    case "number":
      return /^-?\d+(\.\d+)?$/.test(value);
    case "url":
      return /^https?:\/\/\S+$/i.test(value) && URL.canParse(value);
    case "date": {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const at = new Date(`${value}T00:00:00Z`);
      return Number.isFinite(at.getTime()) && at.toISOString().startsWith(value);
    }
    default:
      return true;
  }
}

/** Why a card cannot take these values, or null when it can. A `null` value clears a key. */
export function checkValues(
  properties: ReadonlyArray<TaskProperty>,
  values: Readonly<Record<string, TaskPropertyValue | null>>,
): string | null {
  for (const [key, value] of Object.entries(values)) {
    if (!KEY.test(key)) return `"${key}" is not a custom property.`;
    if (value === null) continue;
    const property = properties.find((item) => item.key === key);
    if (!property) return `This project has no property "${key}".`;
    if (!valueFits(property, value)) return `"${String(value)}" does not fit ${property.label}.`;
  }
  return null;
}

/**
 * The project's list after one property is added, changed or removed. `held` are the values that
 * cards hold for the key now: a new type or option list must fit all of them.
 */
export function editProperties(
  current: ReadonlyArray<TaskProperty>,
  key: string | null,
  edit: TaskBoardPropertySetInput["property"],
  held: ReadonlyArray<TaskPropertyValue>,
): ReadonlyArray<TaskProperty> {
  if (key !== null && !current.some((item) => item.key === key)) {
    throw new Error("This property no longer exists.");
  }
  if (edit === null) return current.filter((item) => item.key !== key);

  const label = edit.label.trim();
  const same = (item: TaskProperty) => item.label.toLowerCase() === label.toLowerCase();
  if (current.some((item) => item.key !== key && same(item))) {
    throw new Error(`This project already has a property named "${label}".`);
  }
  const options = (edit.options ?? []).map((option) => option.trim());
  if (hasOptions(edit.type)) {
    if (options.length === 0) throw new Error("Add at least one option.");
    if (new Set(options).size !== options.length) throw new Error("Each option can appear once.");
    const bad = options.find((option) => !OPTION.test(option));
    if (bad !== undefined) {
      throw new Error(`The option "${bad}" cannot use quotes, commas, brackets or #.`);
    }
  }
  if (key === null && current.length >= MAX_PROPERTIES) {
    throw new Error(`A project can have ${MAX_PROPERTIES} properties.`);
  }
  const next: TaskProperty = {
    key: key ?? keyFor(label, new Set(current.map((item) => item.key))),
    label,
    type: edit.type,
    ...(hasOptions(edit.type) ? { options } : {}),
  };
  const misfits = held.filter((value) => !valueFits(next, value)).length;
  if (misfits > 0) {
    throw new Error(
      `${misfits} ${misfits === 1 ? "task has a value that does" : "tasks have values that do"} not fit this change. Change or clear ${misfits === 1 ? "it" : "them"} first.`,
    );
  }
  return key === null
    ? [...current, next]
    : current.map((item) => (item.key === key ? next : item));
}

/** Changes one property and saves the project's file. Returns the new list. */
export function writeProperty(
  root: string,
  slug: string,
  key: string | null,
  edit: TaskBoardPropertySetInput["property"],
  held: ReadonlyArray<TaskPropertyValue>,
): ReadonlyArray<TaskProperty> {
  const file = fileFor(root, slug);
  let current: TaskProperty[];
  try {
    current = readStrict(file);
  } catch {
    throw new Error(`The property file ${NodePath.basename(file)} is damaged. Fix or remove it.`);
  }
  const next = editProperties(current, key, edit, held);
  NodeFS.mkdirSync(NodePath.dirname(file), { recursive: true });
  // A linked folder must not send the write outside the workspace.
  if (!isRealPathInside(root, NodePath.dirname(file))) {
    throw new Error("The property folder is outside this workspace.");
  }
  // Write beside the file, then rename, so a reader never sees half a list.
  const temp = `${file}.${process.pid}.tmp`;
  NodeFS.writeFileSync(temp, `${JSON.stringify(next, null, 2)}\n`, "utf8");
  NodeFS.renameSync(temp, file);
  return next;
}
