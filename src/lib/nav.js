/* The site map the menu, the palette and the footer share. Three sections;
   a new page joins one of them and does not become a fourth menu item. */
export const SECTIONS = [
  {
    label: 'Board',
    to: '/',
    pages: [
      { to: '/', label: 'Draft board', hint: 'The class in order, on the field' },
      { to: '/leaderboard', label: 'All players', hint: 'Every college player the model has graded' },
      { to: '/big-board', label: 'Big boards', hint: 'Jared’s order, or build your own' },
      { to: '/hs-prospects', label: 'Recruits', hint: 'High school classes and star ratings' },
      { to: '/compare', label: 'Compare', hint: 'Two players side by side' },
      { to: '/predict', label: 'Predict', hint: 'Run the model on any college player' },
    ],
    // reachable from links, highlighted under Board, not worth a menu slot
    also: ['/player', '/services'],
  },
  {
    label: 'Mock draft',
    to: '/mock-draft',
    pages: [
      { to: '/mock-draft', label: 'Mock draft', hint: 'Play out draft night' },
      { to: '/draft-room', label: 'AI Draft Room', hint: 'Compare the board with a scouting panel' },
      { to: '/team-needs', label: 'Team needs', hint: 'NFL depth charts by contract year' },
    ],
  },
  {
    label: 'Track record',
    to: '/backtest',
    pages: [
      { to: '/backtest', label: 'Past drafts', hint: 'How the model did on classes it never saw' },
      { to: '/futures', label: 'Kalshi record', hint: 'The model next to market prices, scored after the draft' },
    ],
  },
];

export const NAV_PAGES = [
  ...SECTIONS.flatMap((s) => s.pages),
  { to: '/services', label: 'College stars', hint: 'The players the model rates highest right now' },
];

const under = (pathname, to) => pathname === to || (to !== '/' && pathname.startsWith(`${to}/`));

export function sectionFor(pathname) {
  return SECTIONS.find((s) => s.pages.some((p) => under(pathname, p.to))
    || (s.also || []).some((to) => under(pathname, to))) || null;
}
