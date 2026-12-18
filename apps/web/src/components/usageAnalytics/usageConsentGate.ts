/**
 * The usage question comes after the tour, for a new profile and for one that had Leonidas before.
 * It also waits while another teaching window (the tour or a spotlight) is open.
 */
export function shouldAskUsageConsent(input: {
  readonly consent: "unknown" | "granted" | "declined";
  readonly hydrated: boolean;
  readonly onboardingCompletedAt: string | null;
  /** True when the saved record is loaded and the tour has ended. */
  readonly tourEnded: boolean;
  /** True while a teaching window is open. */
  readonly teachingOpen: boolean;
}): boolean {
  if (input.consent !== "unknown" || !input.hydrated || input.onboardingCompletedAt === null) {
    return false;
  }
  return input.tourEnded && !input.teachingOpen;
}
