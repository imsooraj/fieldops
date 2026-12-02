// Timings for the menus, in one place.

// The highlight gliding from one entry to another.
export const SLIDE = { type: "spring", stiffness: 380, damping: 34, mass: 0.8 } as const;

const EASE = [0.22, 1, 0.36, 1] as const;

// A sidebar list leaves quickly, then its replacement fades in one entry at a time.
export const LIST = {
  hidden: {},
  shown: { transition: { staggerChildren: 0.045 } },
  gone: { opacity: 0, transition: { duration: 0.14 } },
};

export const LIST_ITEM = {
  hidden: { opacity: 0, y: 6 },
  shown: { opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE } },
};

// A small pop-up appearing and disappearing.
export const FADE = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 6 },
  transition: { duration: 0.18, ease: EASE },
};
