import * as Schema from "effect/Schema";

export class NativeViewResolutionError extends Schema.TaggedError<NativeViewResolutionError>()(
  "NativeViewResolutionError",
  {
    nativeModuleName: Schema.String,
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Could not resolve native view ${this.nativeModuleName}.`;
  }
}
