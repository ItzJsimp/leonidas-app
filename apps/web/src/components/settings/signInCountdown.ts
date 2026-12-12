const DAY_MS = 86_400_000;

export interface SignInCountdown {
  readonly label: string;
  readonly tone: "neutral" | "warning" | "error";
  readonly detail: string;
}

/** Badge text, tone and hover text for a saved sign-in that ends at `expiresAt` (ISO). */
export function getSignInCountdown(expiresAt: string, nowMs: number): SignInCountdown | null {
  const end = Date.parse(expiresAt);
  if (Number.isNaN(end)) return null;
  const when = new Date(end);
  const exact = `${when.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}, ${when.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
  const left = end - nowMs;
  if (left <= 0) {
    const date = when.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return { label: `Signed out ${date}`, tone: "error", detail: `Sign-in ended ${exact}` };
  }
  const days = Math.floor(left / DAY_MS);
  const label =
    days >= 1
      ? `${days} ${days === 1 ? "day" : "days"} left`
      : `${Math.max(1, Math.floor(left / 3_600_000))} h left`;
  return {
    label,
    tone: days < 7 ? "warning" : "neutral",
    detail: `Sign-in ends ${exact}. Using the account renews it.`,
  };
}
