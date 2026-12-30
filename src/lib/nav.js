/* The site map the menu, the palette and the footer share. Five sections is
   what a phone's bottom bar holds; a new page joins one of them. `short` is
   the label where room is tight. A section of one page has no second row. */
export const SECTIONS = [
  {
    label: 'Board',
    to: '/',
    pages: [
      { to: '/', label: 'Draft board', hint: 'The class in order, on the field' },
      { to: '/leaderboard', label: 'All players', hint: 'Every college player the model has graded' },
      { to: '/big-board', label: 'Big boards', hint: 'Jared’s order, or build your own' },
      { to: '/services', label: 'College stars', hint: 'The top players in their own colors' },
      { to: '/hs-prospects', label: 'Recruits', hint: 'High school classes and star ratings' },
      { to: '/compare', label: 'Compare', hint: 'Two players side by side' },
      { to: '/predict', label: 'Predict', hint: 'Run the model on any college player' },
    ],
    // reachable from links, highlighted under Board, not worth a menu slot
    also: ['/player'],
  },
  {
    label: 'Mock draft',
    short: 'Mock',
    to: '/mock-draft',
    pages: [{ to: '/mock-draft', label: 'Mock draft', hint: 'Play out draft night' }],
  },
  {
    label: 'AI Draft Room',
    short: 'AI Room',
    to: '/draft-room',
    pages: [{ to: '/draft-room', label: 'AI Draft Room', hint: 'Out-draft the AI on real past picks' }],
  },
  {
    label: 'Depth charts',
    short: 'Depth',
    to: '/team-needs',
    pages: [{ to: '/team-needs', label: 'Depth charts', hint: 'Every NFL team, and whose contract is up' }],
  },
  {
    label: 'Track record',
    short: 'Record',
    to: '/backtest',
    pages: [
      { to: '/backtest', label: 'Past drafts', hint: 'How the model did on classes it never saw' },
      { to: '/futures', label: 'Kalshi record', hint: 'The model next to market prices, scored after the draft' },
    ],
  },
];

export const NAV_PAGES = SECTIONS.flatMap((s) => s.pages);

const under = (pathname, to) => pathname === to || (to !== '/' && pathname.startsWith(`${to}/`));

export function sectionFor(pathname) {
  return SECTIONS.find((s) => s.pages.some((p) => under(pathname, p.to))
    || (s.also || []).some((to) => under(pathname, to))) || null;
}
