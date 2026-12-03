import { describe, expect, it } from "@effect/vitest";
import * as Schema from "effect/Schema";
import type * as SchemaAST from "effect/SchemaAST";

import * as OrchestrationV2 from "./orchestrationV2.ts";

/**
 * Stored data is JSON text. The server reads it back with `Schema.fromJsonString(<Json schema>)`,
 * so every field of a `...Json` schema must be decodable from plain JSON. A field typed
 * `Schema.DateTimeUtc` is not: it only accepts an in-memory date object, so the stored text
 * fails to decode. Saving works, the next startup cannot read it back, and the app never opens.
 * Use `Schema.DateTimeUtcFromString` for those fields.
 */

/** Paths of every node a JSON text value cannot become. Declarations are DateTime.Utc, Option, and so on. */
function findUndecodableNodes(root: SchemaAST.AST): ReadonlyArray<string> {
  const found: Array<string> = [];
  const seen = new Set<SchemaAST.AST>();
  const walk = (ast: SchemaAST.AST, path: string): void => {
    if (seen.has(ast)) return;
    seen.add(ast);
    switch (ast._tag) {
      case "Declaration":
        found.push(path);
        return;
      case "Objects":
        for (const property of ast.propertySignatures) {
          walk(property.type, `${path}.${String(property.name)}`);
        }
        for (const index of ast.indexSignatures) walk(index.type, `${path}[*]`);
        return;
      case "Arrays":
        ast.elements.forEach((element, i) => walk(element, `${path}[${i}]`));
        ast.rest.forEach((element) => walk(element, `${path}[]`));
        return;
      case "Union": {
        // A field that accepts the string form too decodes from stored text; the date form is
        // for live events (see OrchestrationV2PendingBackgroundTask.startedAt).
        const hasStringForm = ast.types.some((member) => member._tag === "String");
        for (const member of ast.types) {
          if (hasStringForm && member._tag === "Declaration") continue;
          walk(member, path);
        }
        return;
      }
      case "Suspend":
        walk(ast.thunk(), path);
        return;
      default:
        return;
    }
  };
  walk(root, "$");
  return found;
}

const isSchema = (value: unknown): value is Schema.Top =>
  (typeof value === "object" || typeof value === "function") && value !== null && "ast" in value;

const jsonSchemas: ReadonlyArray<readonly [string, Schema.Top]> = Object.entries(
  OrchestrationV2,
).flatMap(([name, value]) =>
  name.endsWith("Json") && isSchema(value) ? [[name, value] as const] : [],
);

describe("stored orchestration schemas", () => {
  it("finds the stored-data schemas this guard is meant to cover", () => {
    // Fails if a rename or a moved export leaves the guard checking nothing.
    expect(jsonSchemas.length).toBeGreaterThan(20);
  });

  it("detects a field that cannot decode from stored JSON", () => {
    const bad = Schema.Struct({ startedAt: Schema.optional(Schema.DateTimeUtc) });
    const good = Schema.Struct({ startedAt: Schema.optional(Schema.DateTimeUtcFromString) });
    expect(findUndecodableNodes(Schema.toEncoded(bad).ast)).toEqual(["$.startedAt"]);
    expect(findUndecodableNodes(Schema.toEncoded(good).ast)).toEqual([]);
    const both = Schema.Struct({
      startedAt: Schema.optional(Schema.Union([Schema.DateTimeUtcFromString, Schema.DateTimeUtc])),
    });
    expect(findUndecodableNodes(Schema.toEncoded(both).ast)).toEqual([]);
  });

  it.each(jsonSchemas.map(([name, schema]) => ({ name, schema })))(
    "$name decodes from stored JSON text in every field",
    ({ schema }) => {
      expect(findUndecodableNodes(Schema.toEncoded(schema).ast)).toEqual([]);
    },
  );
});
