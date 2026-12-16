/**
 * One dictation of any length. The recorder cuts a long take into parts, and each part is written
 * while the user still talks. A part that fails keeps its audio, so a retry sends only that part.
 */
export interface VoiceTake {
  readonly add: (part: Blob) => void;
  /** All words in spoken order. Throws the first failure and keeps every part for another call. */
  readonly text: () => Promise<string>;
}

type Result =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly error: unknown };

/** `transcribe` returns an empty string for a part with no speech. */
export function voiceTake(transcribe: (part: Blob) => Promise<string>): VoiceTake {
  const parts: Array<{ audio: Blob | null; result: Promise<Result> }> = [];
  const run = (audio: Blob): Promise<Result> =>
    transcribe(audio).then(
      (text) => ({ ok: true, text: text.trim() }),
      (error: unknown) => ({ ok: false, error }),
    );
  let asked = false;
  return {
    add: (audio) => void parts.push({ audio, result: run(audio) }),
    text: async () => {
      const again = asked;
      asked = true;
      const words: string[] = [];
      let failure: { readonly error: unknown } | null = null;
      for (const part of parts) {
        let result = await part.result;
        if (!result.ok && again && part.audio) {
          part.result = run(part.audio);
          result = await part.result;
        }
        if (result.ok) {
          part.audio = null;
          if (result.text) words.push(result.text);
        } else failure ??= { error: result.error };
      }
      if (failure) throw failure.error;
      return words.join(" ");
    },
  };
}
