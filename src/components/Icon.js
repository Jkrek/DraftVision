import React from 'react';

/*
 * Icon — the seven glyphs the interface uses, drawn inline.
 *
 * These replace the Font Awesome stylesheet and its 150 KB web font, which
 * every visit downloaded from a third-party CDN to draw this handful of
 * shapes. Sized by the surrounding font-size (1em) and coloured by
 * currentColor, as the <i class="fas …"> elements were.
 */
const PATHS = {
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.6-3.6" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2.5M12 19.5V22M4.2 4.2 6 6M18 18l1.8 1.8M2 12h2.5M19.5 12H22M4.2 19.8 6 18M18 6l1.8-1.8" /></>,
  moon: <path d="M20.5 13.2A8.5 8.5 0 1 1 10.8 3.5a6.6 6.6 0 0 0 9.7 9.7z" />,
  bars: <path d="M4 7h16M4 12h16M4 17h16" />,
  times: <path d="M6 6l12 12M18 6 6 18" />,
  'arrow-right': <path d="M5 12h14M13 6l6 6-6 6" />,
  bolt: <path d="M13 2 5 13.5h6L10 22l9-12.5h-6z" />,
};

export default function Icon({ name, className }) {
  return (
    <svg
      className={`dv-icon${className ? ` ${className}` : ''}`}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name] || null}
    </svg>
  );
}
