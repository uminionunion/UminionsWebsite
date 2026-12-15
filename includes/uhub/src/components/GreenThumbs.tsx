// README 13.055 (Salem, question K): the green 👍 / 👎 (Salem's GreenEmoji002 / 003) with their counts, used on chat-room
// messages, World Feed posts, and UnionRadio episodes in profiles. Only signed-in members can press them (the server checks too).
// The total that hides things (5), reports them (10) and deletes them (30) is 👎 − 👍; both counts are always shown.
import React from 'react';

export const HIDE_AT = 5; // the same numbers as uhub-api/server/community-votes.ts
export const netDislikes = (up: number | undefined, down: number | undefined) => Math.max(0, (down || 0) - (up || 0));
export const isHiddenByVotes = (up: number | undefined, down: number | undefined) => netDislikes(up, down) >= HIDE_AT;

const UP = '/EmojisForUminionWebsite/GreenEmoji002ThumbsUp.webp';
const DOWN = '/EmojisForUminionWebsite/GreenEmoji003ThumbsDown.webp';
const button = 'inline-flex items-center gap-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-xs text-gray-200 hover:border-gray-600 hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60';

export default function GreenThumbs({ up, down, myVote, onVote, signedIn, size = 16 }: {
  up: number; down: number; myVote?: number; onVote: (vote: 1 | -1) => void; signedIn: boolean; size?: number;
}) {
  const title = signedIn ? undefined : 'Log in to like or dislike';
  return <span className="inline-flex items-center gap-1" data-green-thumbs>
    <button type="button" className={button} disabled={!signedIn} title={title ?? (myVote === 1 ? 'Take back your like' : 'Like')}
      aria-pressed={myVote === 1} aria-label={`Like (${up})`} onClick={event => { event.stopPropagation(); onVote(1); }}>
      <img src={UP} alt="" aria-hidden width={size} height={size} style={{ width: size, height: size }} className={myVote === 1 ? '' : 'opacity-60'} />{up}
    </button>
    <button type="button" className={button} disabled={!signedIn} title={title ?? (myVote === -1 ? 'Take back your dislike' : 'Dislike')}
      aria-pressed={myVote === -1} aria-label={`Dislike (${down})`} onClick={event => { event.stopPropagation(); onVote(-1); }}>
      <img src={DOWN} alt="" aria-hidden width={size} height={size} style={{ width: size, height: size }} className={myVote === -1 ? '' : 'opacity-60'} />{down}
    </button>
  </span>;
}

/** "Hidden by members": the thing stays in place; one click shows it (Salem: 5 thumbs down hides it, clicking unhides it). */
export function HiddenByVotes({ up, down, onShow, what = 'message' }: { up: number; down: number; onShow: () => void; what?: string }) {
  return <button type="button" onClick={event => { event.stopPropagation(); onShow(); }} data-hidden-by-votes
    className="w-full rounded border border-dashed border-gray-600 bg-transparent px-2 py-1 text-left text-xs italic text-gray-400 hover:bg-gray-800">
    This {what} was hidden by members ({netDislikes(up, down)} more 👎 than 👍). Click to show it.
  </button>;
}
