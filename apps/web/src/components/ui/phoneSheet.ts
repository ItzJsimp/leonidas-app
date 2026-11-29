// Shared classes that turn a floating popup into a bottom sheet under 640 px (`max-sm`).
// Menu, popover and select use them, so every picker slides up the same way.

/** Floating UI places the positioner with inline styles, so the sheet needs `!` to win. */
const PHONE_SHEET_POSITIONER_CLASS =
  "max-sm:fixed! max-sm:inset-x-0! max-sm:top-auto! max-sm:bottom-0! max-sm:h-auto! max-sm:w-full! max-sm:max-w-none! max-sm:transform-none!";

/** Slides up from the bottom edge. Reduced motion shows it with no slide. */
const PHONE_SHEET_MOTION_CLASS =
  "max-sm:h-auto max-sm:w-full max-sm:max-w-none max-sm:transition-[translate] max-sm:duration-300 max-sm:ease-[cubic-bezier(0.32,0.72,0,1)] max-sm:data-ending-style:translate-y-full max-sm:data-starting-style:translate-y-full max-sm:data-ending-style:scale-100 max-sm:data-starting-style:scale-100 max-sm:data-ending-style:opacity-100 max-sm:data-starting-style:opacity-100 max-sm:motion-reduce:transition-none";

/** Rounded top, flat bottom, clear of the home bar. */
const PHONE_SHEET_SHAPE_CLASS =
  "max-sm:rounded-t-2xl max-sm:rounded-b-none max-sm:pb-safe max-sm:shadow-none";

/** The dimmed screen behind a sheet. It takes the outside tap, so tapping away only closes it. */
const PHONE_SHEET_BACKDROP_CLASS =
  "fixed inset-0 z-[129] hidden bg-black/40 transition-opacity duration-300 data-ending-style:opacity-0 data-starting-style:opacity-0 max-sm:block";

export {
  PHONE_SHEET_BACKDROP_CLASS,
  PHONE_SHEET_MOTION_CLASS,
  PHONE_SHEET_POSITIONER_CLASS,
  PHONE_SHEET_SHAPE_CLASS,
};
