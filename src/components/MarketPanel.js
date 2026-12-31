/* Reading a player's rows from /api/edge/player: which question each one asks,
   whether we have a number for it, and the gap. PlayerReport and Predict share
   these. Rows are read-only public prices. */

const KIND_ORDER = { top_n: 0, pick_eq: 1, heisman: 2 };

/* Row → { kind, n, label }. Prefers the API's `question`; until the backend
   lands it, derives the kind from the ticker prefix / title. */
export function questionOf(row) {
  if (row && row.question && row.question.kind) return row.question;
  const ticker = String((row && (row.ticker || row.series)) || '');
  const title = String((row && row.title) || '');
  const topN = title.match(/top[ -](\d+)/i);
  if (/^KXNFLDRAFTTOP/i.test(ticker) || topN) {
    const n = topN ? Number(topN[1]) : null;
    return { kind: 'top_n', n, label: n ? `Top-${n} pick` : 'Top-N pick' };
  }
  if (/^KXHEISMAN/i.test(ticker) || /heisman/i.test(title)) {
    return { kind: 'heisman', n: null, label: 'Heisman' };
  }
  if (/^KXNFLDRAFT1(ST)?(-|$)/i.test(ticker) || /^KXNFLDRAFTPICK/i.test(ticker)
    || /#1 overall|first overall|1st overall/i.test(title)) {
    return { kind: 'pick_eq', n: 1, label: '#1 overall' };
  }
  return { kind: 'unknown', n: null, label: 'Other' };
}

export const isPriced = (row) => !!row
  && row.yes_price_cents != null && row.model_prob != null;

/* Signed gap, model − market (the API's `edge`; recomputed when absent). */
export function gapOf(row) {
  if (!row) return null;
  if (row.edge != null && Number.isFinite(Number(row.edge))) return Number(row.edge);
  if (!isPriced(row)) return null;
  return Number(row.model_prob) - Number(row.yes_price_cents);
}

/* Unambiguous rows from a /api/edge/player payload, in Top-5 → #1 → Heisman
   order; [] for every non-ok state. */
export function playerRows(payload) {
  if (!payload || payload.state !== 'ok' || !Array.isArray(payload.markets)) return [];
  return payload.markets
    .filter((r) => r && !r.match_ambiguous)
    .map((r) => ({ row: r, q: questionOf(r) }))
    .sort((a, b) => (KIND_ORDER[a.q.kind] ?? 3) - (KIND_ORDER[b.q.kind] ?? 3));
}

/* The one row the hero card / predict report care about: a priced top-5. */
export function topFiveRow(payload) {
  const hit = playerRows(payload).find(({ row, q }) => q.kind === 'top_n' && q.n === 5 && isPriced(row));
  return hit ? hit.row : null;
}

export const fmtGap = (g) => (g == null ? '—'
  : `${g < 0 ? '−' : g > 0 ? '+' : ''}${Math.abs(Math.round(g))}`);
