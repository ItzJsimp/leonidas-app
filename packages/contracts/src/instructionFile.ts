import * as Schema from "effect/Schema";

import { ProjectId } from "./baseSchemas.ts";
import { ProviderInstanceId } from "./providerInstance.ts";

/** Which instruction file to open. The server maps a kind to a path; a client never sends one. */
export const InstructionFileKind = Schema.Literals(["shared", "local", "personal"]);
export type InstructionFileKind = typeof InstructionFileKind.Type;

/** Longest instruction file the editor reads or writes, in characters. */
export const INSTRUCTION_FILE_MAX_LENGTH = 200_000;

export const InstructionFileReadInput = Schema.Struct({
  projectId: ProjectId,
  providerInstanceId: ProviderInstanceId,
  kind: InstructionFileKind,
});
export type InstructionFileReadInput = typeof InstructionFileReadInput.Type;

export const InstructionFileReadResult = Schema.Struct({
  /** Short name for display, such as `CLAUDE.md` or `~/.claude/CLAUDE.md`. */
  fileName: Schema.String,
  /** A missing file reads as empty. */
  contents: Schema.String,
  exists: Schema.Boolean,
  /** Other instruction files of this provider that exist, for the "Also loads" line. */
  alsoLoads: Schema.Array(Schema.String),
});
export type InstructionFileReadResult = typeof InstructionFileReadResult.Type;

export const InstructionFileWriteInput = Schema.Struct({
  ...InstructionFileReadInput.fields,
  contents: Schema.String.check(Schema.isMaxLength(INSTRUCTION_FILE_MAX_LENGTH)),
});
export type InstructionFileWriteInput = typeof InstructionFileWriteInput.Type;

export const InstructionFileWriteResult = Schema.Struct({
  fileName: Schema.String,
});
export type InstructionFileWriteResult = typeof InstructionFileWriteResult.Type;

export class InstructionFileError extends Schema.TaggedError<InstructionFileError>()(
  "InstructionFileError",
  {
    message: Schema.String,
    cause: Schema.optional(Schema.Defect()),
  },
) {}
