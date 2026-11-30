export function truncate(text: string, maxLength = 50): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLength) {
    return trimmed;
  }

  return `${trimmed.slice(0, maxLength)}...`;
}

/**
 * A short stand-in title from the user's own words, shown until the real title is made: whole
 * words only, at most 6 words and 40 characters. A cut title ends with an ellipsis.
 */
export function seedTitle(text: string, maxWords = 6, maxChars = 40): string {
  const words = text.trim().split(/\s+/u);
  const kept = words.slice(0, maxWords);
  while (kept.length > 1 && kept.join(" ").length > maxChars) kept.pop();
  const title = kept.join(" ").slice(0, maxChars).trimEnd();
  return kept.length < words.length || title.length < kept.join(" ").length ? `${title}…` : title;
}
