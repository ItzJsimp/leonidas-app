/** The key hints at the bottom of a skills menu. Plain text, and hidden on a phone. */
export function SkillMenuHints() {
  return (
    <span className="flex items-center gap-3 whitespace-nowrap max-sm:hidden">
      <span>↑↓ Move</span>
      <span>Enter Start</span>
      <span>Alt S Star</span>
      <span>Esc Close</span>
    </span>
  );
}
