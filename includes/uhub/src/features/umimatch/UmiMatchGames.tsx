// UmiMatch#22 games between two matches (13.042, Salem; README section 17). More game ideas: Quest 67.
// 13.043 (Salem): the game is ALWAYS picked at random by the server (nobody chooses): tic-tac-toe or Make Art Together
// (UmiMatchArt.tsx; a shared drawing page for 10 minutes, only once per match).
// The server decides everything (whose turn, who won, play time): uhub-api/server/umimatch.ts "games". Moves arrive live over
// Socket.IO (umimatchGame; drawing lines: umimatchArt), so both people see the change at once. Games are deleted on unmatch.
// Game match (both swiped down): the chat is locked until they have played CHAT_UNLOCK_SECONDS (90) together.
import React from 'react';
import { Shuffle } from 'lucide-react';
import { Button } from '../../components/ui/button';
import type { PairInfo } from './umimatch-shared';
import { ArtBoard, type ArtStroke } from './UmiMatchArt';

export interface UmiGame {
  id: number; kind: 'tictactoe' | 'art' | string; turn: number | null; status: 'playing' | 'won' | 'draw' | 'done'; winner: number | null;
  // tic-tac-toe
  board?: ('X' | 'O' | null)[]; x?: number; o?: number;
  // Make Art Together (13.043)
  strokes?: ArtStroke[]; endsAt?: string;
}

export const TicTacToeBoard = ({ game, me, them, onMove, busy }: {
  game: UmiGame; me: number; them: string; onMove: (cell: number) => void; busy?: boolean;
}) => {
  const myMark = game.x === me ? 'X' : 'O';
  const status = game.status === 'playing'
    ? (game.turn === me ? `Your turn (you are ${myMark})` : `${them}'s turn…`)
    : game.status === 'draw' ? "It's a draw!" : game.winner === me ? 'You won!' : `${them} won!`;
  return <div className="space-y-2 text-center">
    <p className="text-sm font-bold" role="status">{status}</p>
    <div className="mx-auto grid w-48 grid-cols-3 gap-1" role="grid" aria-label="Tic-tac-toe board">
      {(game.board || []).map((mark, cell) => (
        <button key={cell} type="button" aria-label={`Square ${cell + 1}${mark ? `, ${mark}` : ''}`}
          disabled={busy || !!mark || game.status !== 'playing' || game.turn !== me}
          onClick={() => onMove(cell)}
          className={`flex h-16 items-center justify-center rounded border border-gray-700 bg-gray-900 p-0 text-3xl font-black ${mark === 'X' ? 'text-red-400' : 'text-cyan-300'} enabled:hover:bg-gray-800`}>
          {mark || ''}
        </button>
      ))}
    </div>
  </div>;
};

/** The game area of a chat: the current game, or a button that starts a RANDOM one. */
export const GamePanel = ({ game, me, them, busy, onMove, onStroke, onNewGame }: {
  game: UmiGame | null; me: number; them: string; busy?: boolean;
  onMove: (cell: number) => void; onStroke: (stroke: Omit<ArtStroke, 'by'>) => Promise<boolean>; onNewGame: () => void;
}) => {
  const [, redraw] = React.useState(0);
  const artEnds = game?.kind === 'art' && game.status === 'playing' && game.endsAt ? Date.parse(game.endsAt) : 0;
  React.useEffect(() => { // when the drawing time runs out, show the "another game" button
    if (!artEnds || artEnds <= Date.now()) return;
    const t = window.setTimeout(() => redraw(n => n + 1), artEnds - Date.now() + 500);
    return () => window.clearTimeout(t);
  }, [artEnds]);
  const going = game?.status === 'playing' && !(artEnds && artEnds <= Date.now());
  const start = <Button size="sm" onClick={onNewGame} disabled={busy}><Shuffle className="mr-1 h-4 w-4" />{game ? 'Play another random game' : 'Start a random game'}</Button>;
  if (!game) return <div className="space-y-2 text-center">
    <p className="text-sm text-gray-300">Play a game with {them}. It's picked at random: tic-tac-toe, or Make Art Together (draw on one page for 10 minutes; only once per match).</p>
    {start}
  </div>;
  return <div className="space-y-3">
    {game.kind === 'art'
      ? <ArtBoard strokes={game.strokes || []} endsAt={game.endsAt || new Date().toISOString()} them={them} onStroke={onStroke} />
      : <TicTacToeBoard game={game} me={me} them={them} busy={busy} onMove={onMove} />}
    {!going && <div className="text-center">{start}</div>}
  </div>;
};

/** The note shown while a game match's chat is still locked. */
export const ChatLockNote = ({ pair }: { pair: PairInfo }) => {
  const left = Math.max(0, pair.unlockSeconds - pair.playSeconds);
  return <p className="rounded bg-blue-950 p-2 text-center text-xs text-blue-200">
    🎮 You matched by both swiping down, so you play first. Your chat opens after {pair.unlockSeconds} seconds of playing together
    ({left > 0 ? `about ${left}s to go` : 'almost there'}).
  </p>;
};
