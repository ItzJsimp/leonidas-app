import type * as Schema from "effect/Schema";

type Schemas = Record<string, Schema.Json>;

const REF_PREFIX = "#/components/schemas/";
const RESERVED = new Set(["Schema", "Record", "ReadonlyArray"]);

const isNested = (name: string) => name.includes("__");
const definitionName = (name: string) => name.slice(name.indexOf("__") + 2);

function mapRefs(value: Schema.Json, rename: (name: string) => string): Schema.Json {
  if (Array.isArray(value)) return value.map((entry) => mapRefs(entry, rename));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key,
      key === "$ref" && typeof child === "string" && child.startsWith(REF_PREFIX)
        ? `${REF_PREFIX}${rename(child.slice(REF_PREFIX.length))}`
        : mapRefs(child, rename),
    ]),
  );
}

function groupBy<K>(names: Iterable<string>, keyOf: (name: string) => K): Map<K, string[]> {
  const groups = new Map<K, string[]>();
  for (const name of names) {
    const key = keyOf(name);
    const group = groups.get(key);
    if (group) group.push(name);
    else groups.set(key, [name]);
  }
  return groups;
}

/**
 * Codex repeats every shared definition in each message file, so `Thread` arrives as
 * `V2ThreadReadResponse__Thread`, `V2ThreadForkResponse__Thread` and so on. Emit one copy per
 * distinct shape. A definition with one shape takes its bare name (`Thread`); one whose shapes
 * differ between files keeps the first file's qualified name for each shape.
 */
export function mergeDefinitions(schemas: Schemas): Schemas {
  const names = Object.keys(schemas).toSorted();

  // Refs compare by group, not by name, so refine the groups until they stop splitting.
  let groupOf = new Map(names.map((name) => [name, ""]));
  let groupCount = 0;
  let groups: Map<string, string[]>;
  for (;;) {
    groups = groupBy(names, (name) => {
      const shape = JSON.stringify(mapRefs(schemas[name]!, (ref) => groupOf.get(ref) ?? ref));
      return isNested(name) ? `${definitionName(name)}:${shape}` : name;
    });
    if (groups.size === groupCount) break;
    groupCount = groups.size;
    groupOf = new Map(
      [...groups.values()].flatMap((group, index) =>
        group.map((name) => [name, String(index)] as const),
      ),
    );
  }

  const nestedGroups = [...groups.values()].filter((group) => isNested(group[0]!));
  const shapesOf = groupBy(
    nestedGroups.map((group) => group[0]!),
    definitionName,
  );
  const topLevel = new Set(names.filter((name) => !isNested(name)));
  const isTaken = (bare: string) =>
    RESERVED.has(bare) ||
    // Method tables look a type up by its bare name first, then with these prefixes.
    ["", "V1", "V2", "SerdeJson"].some((prefix) => topLevel.has(`${prefix}${bare}`));

  const renamed = new Map<string, string>();
  for (const group of nestedGroups) {
    const bare = definitionName(group[0]!);
    const target = shapesOf.get(bare)!.length === 1 && !isTaken(bare) ? bare : group[0]!;
    for (const name of group) renamed.set(name, target);
  }

  const merged: Schemas = {};
  for (const name of names) {
    merged[renamed.get(name) ?? name] ??= mapRefs(schemas[name]!, (ref) => renamed.get(ref) ?? ref);
  }
  return merged;
}
