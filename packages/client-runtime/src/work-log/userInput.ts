import { type UserInputAttachmentAnswerPayload } from "@t3tools/contracts";

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

export function getQuestionAnswerText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(getQuestionAnswerText).filter(Boolean).join(", ");
  const nested = record(value);
  return nested ? getQuestionAnswerText(nested.answers) : "";
}

export function getQuestionTextPreview(answer: UserInputAttachmentAnswerPayload): string {
  return Object.values(answer.questionTextById ?? {})
    .map((text) => text.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" · ");
}

export function getQuestionAnswerPreview(answer: UserInputAttachmentAnswerPayload): string {
  const answers = Object.values(answer.answers).map(getQuestionAnswerText).filter(Boolean);
  const attachments = Object.values(answer.attachmentsByQuestionId)
    .flat()
    .map((attachment) => attachment.name);
  return (
    answers.length > 0
      ? answers.join(" · ")
      : attachments.length > 0
        ? attachments.join(", ")
        : Object.values(answer.questionTextById ?? {}).join(" · ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

export function hasQuestionAnswer(answer: UserInputAttachmentAnswerPayload): boolean {
  return (
    Object.values(answer.answers).some(getQuestionAnswerText) ||
    Object.values(answer.attachmentsByQuestionId).some((attachments) => attachments.length > 0)
  );
}

/** The turn-wide note sent with the answers. Read safely: older payloads do not carry it. */
export function getQuestionAdditionalContext(answer: UserInputAttachmentAnswerPayload): string {
  const value = record(answer)?.additionalContext;
  return typeof value === "string" ? value.trim() : "";
}

/**
 * The replies of one response that stay visible around its questions: each
 * reply before the last question, and the first reply after it. Later progress
 * lines fold as usual.
 */
export function questionMilestoneReplyIds(
  response: ReadonlyArray<{ readonly id: string; readonly kind: "reply" | "question" }>,
): string[] {
  const lastQuestion = response.findLastIndex((entry) => entry.kind === "question");
  if (lastQuestion < 0) return [];
  const replyAfter = response.findIndex(
    (entry, index) => index > lastQuestion && entry.kind === "reply",
  );
  return response.flatMap((entry, index) =>
    entry.kind === "reply" && (index < lastQuestion || index === replyAfter) ? [entry.id] : [],
  );
}
