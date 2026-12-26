export const SHOW_FROM = 20;
const DAY = 86_400_000;

// Votes lose weight with age. Without this, early questions fill the top of the page and
// new ones are never seen: https://arxiv.org/pdf/1807.04448 (Decide Madrid).
// A negative total ranks like zero: downvotes can hold a question back, never bury it.
export const rank = (q, now) => (Math.max(q.score, 0) + 1) / Math.sqrt((now - q.opened_at) / DAY + 2);

// Small totals are hidden, because early votes sway later ones.
export const publicScore = (score) => (score >= SHOW_FROM ? score : null);
