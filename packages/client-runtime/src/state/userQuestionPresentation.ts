import type { UserInputQuestion } from "@t3tools/contracts";

const plainText = (text: string) => text.replace(/\*\*|_(?=\()|(?<=\))_/g, "").trim();

const REASON_LABEL = /(?:^|(?<=[.!?]\s+)|\n\s*)(Why|Wins when|Flips if):\s*/g;

/** Splits "Why: a. Wins when: b." into labelled lines. Other text stays one unlabelled line. */
function splitReasons(description: string) {
  const parts = description.split(REASON_LABEL);
  const reasons: Array<{ readonly label: string | null; readonly text: string }> = [];
  for (let index = 0; index < parts.length; index += 2) {
    const text = parts[index]!.trim();
    if (text) reasons.push({ label: index === 0 ? null : parts[index - 1]!, text });
  }
  return reasons.length > 0 || !description ? reasons : [{ label: null, text: description }];
}

/** Repair complete grill-style option blocks for display only; provider answer values stay exact. */
export function deriveUserQuestionPresentation(
  input: Pick<UserInputQuestion, "question" | "options">,
) {
  const text = plainText(input.question);
  const blocks = [...text.matchAll(/(?:^|\s)-\s+([A-Z])\)\s+([^:\n]+):\s*/g)];
  const canExtract =
    blocks.length > 0 &&
    blocks.length === input.options.length &&
    blocks.every((block, index) => block[1] === String.fromCharCode(65 + index));
  // "A:" and "1." are markers only when every option carries its own. "A: drive" alone is a label.
  const marker = (index: number) =>
    new RegExp(`^(?:${String.fromCharCode(65 + index)}\\s*[:.]|${index + 1}\\s*[:.)])\\s+`);
  const allMarked = input.options.every((option, index) =>
    marker(index).test(plainText(option.label)),
  );
  const recommendation = canExtract ? /➡️\s*Recommended:\s*([A-Z])\s*[—–-]?\s*/.exec(text) : null;
  return {
    question: canExtract
      ? text
          .slice(0, blocks[0]!.index)
          .replace(/^❓\s*/, "")
          .trim()
      : input.question,
    options: input.options.map((option, index) => {
      const letter = String.fromCharCode(65 + index);
      const label = plainText(option.label)
        .replace(/\s*\(recommended\)\s*$/i, "")
        .replace(allMarked ? marker(index) : /^[A-Z]\s*[)\u2014\u2013-]\s*/, "");
      const recommended =
        (label.length > 0 && /\s*\(recommended\)\s*$/i.test(option.label)) ||
        recommendation?.[1] === letter;
      const block = canExtract ? blocks[index] : undefined;
      const extracted = block
        ? text
            .slice(
              block.index + block[0].length,
              blocks[index + 1]?.index ?? recommendation?.index ?? text.length,
            )
            .trim()
        : undefined;
      const description =
        option.description && option.description !== option.label ? option.description : extracted;
      const rationale =
        recommended && recommendation
          ? text.slice(recommendation.index + recommendation[0].length).trim()
          : undefined;
      const fullDescription = [description, rationale].filter(Boolean).join(" ");
      return {
        letter,
        label: label || option.label,
        recommended,
        description: fullDescription,
        reasons: splitReasons(fullDescription),
        value: option.value ?? option.label,
      };
    }),
  };
}
