import { PROVIDER_SEND_TURN_MAX_INPUT_CHARS } from "@t3tools/contracts";
import { expandAssistantCitationsForProvider } from "@t3tools/shared/assistantCitations";

type ComposerSubmitEvent = { preventDefault: () => void };

type ComposerSubmissionInput = {
  prompt: string;
  providerInput?: string;
  submissionTarget: "provider-turn" | "pending-user-input";
};

export function getComposerPromptLengthValidationMessage(prompt: string): string | null {
  const normalizedPrompt = prompt.trim();
  const inputLength = Math.max(
    normalizedPrompt.length,
    expandAssistantCitationsForProvider(normalizedPrompt).length,
  );
  const excessCharacters = inputLength - PROVIDER_SEND_TURN_MAX_INPUT_CHARS;
  if (excessCharacters <= 0) return null;

  const characterLabel = excessCharacters === 1 ? "character" : "characters";
  return `The message is ${excessCharacters.toLocaleString("en-US")} ${characterLabel} over the ${PROVIDER_SEND_TURN_MAX_INPUT_CHARS.toLocaleString("en-US")}-character limit. Make it shorter, or split it in two, before you send it.`;
}

export function getComposerSubmissionValidationMessage(
  options: ComposerSubmissionInput,
): string | null {
  return options.submissionTarget === "provider-turn"
    ? getComposerPromptLengthValidationMessage(options.providerInput ?? options.prompt)
    : null;
}

/** What to tell the user when Enter or Send cannot send. Null when nothing blocks the send. */
export function getBlockedSendNotice(input: {
  noProviderAvailable: boolean;
  showProviderUnavailable: boolean;
  sendDisabledReason: string | null;
  providerSendBlockReason: string | null;
}): { title: string; description: string; offerAccountSettings: boolean } | null {
  if (input.noProviderAvailable) {
    return input.showProviderUnavailable
      ? {
          title: "No AI account is ready",
          description: "Connect an AI account to send. Your message stays here.",
          offerAccountSettings: true,
        }
      : {
          title: "Your AI accounts still load",
          description: "Send the message again in a moment. Your message stays here.",
          offerAccountSettings: false,
        };
  }
  if (input.sendDisabledReason === null) return null;
  return {
    title: "The message was not sent",
    description: input.sendDisabledReason,
    offerAccountSettings: input.sendDisabledReason === input.providerSendBlockReason,
  };
}

export function submitComposerDraft(
  options: ComposerSubmissionInput & {
    event: ComposerSubmitEvent | undefined;
    onSend: (event?: ComposerSubmitEvent) => boolean | void;
  },
): { validationMessage: string | null; didDispatch: boolean } {
  const validationMessage = getComposerSubmissionValidationMessage(options);
  if (validationMessage) {
    options.event?.preventDefault();
    return { validationMessage, didDispatch: false };
  }

  if (options.onSend(options.event) === false) {
    options.event?.preventDefault();
    return { validationMessage: null, didDispatch: false };
  }
  return { validationMessage: null, didDispatch: true };
}
