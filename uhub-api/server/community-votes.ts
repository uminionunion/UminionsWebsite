// README 13.055 (Salem, question K): one rule for green thumbs up / green thumbs down everywhere people talk or share sound
// (chat-room messages, World Feed posts, UnionRadio episodes and talks). Only the TOTAL counts:
//   total = thumbs down − thumbs up (never below 0)
//   total ≥ 5   hidden: shown as "Hidden by members" and opened with one click (a hidden episode/talk keeps its time slot and
//               keeps airing; it just does not play for a listener until they click to continue)
//   total ≥ 10  also sent to the admins as an automatic report (once), still hidden
//   total ≥ 30  deleted
// Example (Salem): 28 thumbs up + 30 thumbs down → total 2 → nothing happens (both counts are still shown).
//                  24 thumbs up + 30 thumbs down → total 6 → hidden, still playable with a click.
// Pure functions (no database), tested in tests/community-votes.test.mjs.

export const HIDE_AT = 5;
export const REPORT_AT = 10;
export const DELETE_AT = 30;

export type VoteLevel = 'ok' | 'hidden' | 'reported' | 'deleted';

export const netDislikes = (upvotes: unknown, downvotes: unknown) =>
  Math.max(0, (Number(downvotes) || 0) - (Number(upvotes) || 0));

export function voteLevel(upvotes: unknown, downvotes: unknown): VoteLevel {
  const total = netDislikes(upvotes, downvotes);
  if (total >= DELETE_AT) return 'deleted';
  if (total >= REPORT_AT) return 'reported';
  if (total >= HIDE_AT) return 'hidden';
  return 'ok';
}

/**
 * One member's click on 👍 (1) or 👎 (-1) when they had `previous` (1, -1 or 0): clicking the same thumb again takes it back,
 * clicking the other one switches. Returns the member's new vote and how the two counts change.
 */
export function applyVote(previous: number, clicked: 1 | -1) {
  const next = previous === clicked ? 0 : clicked;
  return {
    next,
    up: (next === 1 ? 1 : 0) - (previous === 1 ? 1 : 0),
    down: (next === -1 ? 1 : 0) - (previous === -1 ? 1 : 0),
  };
}
