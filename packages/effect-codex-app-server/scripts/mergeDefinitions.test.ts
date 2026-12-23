import type * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import { mergeDefinitions } from "./mergeDefinitions.ts";

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const object = (properties: Record<string, Schema.Json>): Schema.Json => ({
  type: "object",
  properties,
});

describe("mergeDefinitions", () => {
  it("emits one copy of a definition that has the same shape in every file", () => {
    const merged = mergeDefinitions({
      Read: object({ thread: ref("Read__Thread") }),
      Read__Thread: object({ parent: ref("Read__Thread"), id: ref("Read__Id") }),
      Read__Id: { type: "string" },
      Fork: object({ thread: ref("Fork__Thread") }),
      Fork__Thread: object({ parent: ref("Fork__Thread"), id: ref("Fork__Id") }),
      Fork__Id: { type: "string" },
    });
    expect(merged).toEqual({
      Read: object({ thread: ref("Thread") }),
      Fork: object({ thread: ref("Thread") }),
      Thread: object({ parent: ref("Thread"), id: ref("Id") }),
      Id: { type: "string" },
    });
  });

  it("keeps definitions apart when only something they refer to differs", () => {
    const merged = mergeDefinitions({
      A__Item: object({ kind: ref("A__Kind") }),
      A__Kind: { enum: ["x"] },
      B__Item: object({ kind: ref("B__Kind") }),
      B__Kind: { enum: ["x", "y"] },
      C__Item: object({ kind: ref("C__Kind") }),
      C__Kind: { enum: ["x", "y"] },
    });
    expect(Object.keys(merged).toSorted()).toEqual(["A__Item", "A__Kind", "B__Item", "B__Kind"]);
    expect(merged.B__Item).toEqual(object({ kind: ref("B__Kind") }));
  });

  it("keeps the qualified name when a message already uses the bare one", () => {
    const merged = mergeDefinitions({
      V2StartParams: object({}),
      ClientRequest__StartParams: { type: "string" },
      A__Path: { type: "string" },
      B__Name: { type: "string" },
    });
    expect(Object.keys(merged).toSorted()).toEqual([
      "ClientRequest__StartParams",
      "Name",
      "Path",
      "V2StartParams",
    ]);
  });
});
