import confetti from 'canvas-confetti';
import { useEffect, useState } from 'react';
import type { RoomView } from '../../../shared/protocol';
import { emitAck, socket } from '../lib/socket';
import { play } from '../lib/sound';
import { formatTime } from './Game';

export default function Victory({ room }: { room: RoomView }) {
  const game = room.game!;
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const coop = game.mode === 'coop';
  const iWon = game.winnerId === room.you;
  const winner = room.players.find((p) => p.id === game.winnerId);
  const moves = coop ? Object.values(game.moves).reduce((a, b) => a + b, 0) : game.moves[room.you] ?? 0;
  const happy = coop || iWon;

  useEffect(() => {
    play('win');
    if (!happy) return;
    const end = Date.now() + 1800;
    const colors = room.players.map((p) => p.color).concat('#ffffff', '#fde047');
    const frame = () => {
      confetti({ particleCount: 5, angle: 60, spread: 60, origin: { x: 0, y: 0.7 }, colors });
      confetti({ particleCount: 5, angle: 120, spread: 60, origin: { x: 1, y: 0.7 }, colors });
      if (Date.now() < end) requestAnimationFrame(frame);
    };
    confetti({ particleCount: 120, spread: 90, origin: { y: 0.6 }, colors });
    frame();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.id]);

  async function replay() {
    setError(null);
    const res = await emitAck('game:start');
    if (!res.ok) setError(res.error);
  }

  if (!open)
    return (
      <button className="btn-primary fixed bottom-20 left-1/2 z-40 -translate-x-1/2 shadow-xl" onClick={() => setOpen(true)}>
        🏆 Résultats
      </button>
    );

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
      <div className="card bubble w-full max-w-sm space-y-4 p-6 text-center">
        <div className="text-6xl">{coop ? '🎉' : iWon ? '🏆' : '😅'}</div>
        <h2 className="text-2xl font-black">
          {coop ? 'Bravo, puzzle terminé ensemble !' : iWon ? 'Tu as gagné la course !' : `${winner?.name ?? "L'autre joueur"} a gagné !`}
        </h2>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-orange-50 p-3 dark:bg-stone-800">
            <div className="text-xs font-bold opacity-60">Temps</div>
            <div className="text-xl font-black">{formatTime((game.finishedAt ?? Date.now()) - game.startedAt)}</div>
          </div>
          <div className="rounded-2xl bg-orange-50 p-3 dark:bg-stone-800">
            <div className="text-xs font-bold opacity-60">{coop ? 'Coups à deux' : 'Tes coups'}</div>
            <div className="text-xl font-black">{moves}</div>
          </div>
        </div>
        {error && <p className="text-sm font-bold text-red-500">{error}</p>}
        <button className="btn-primary w-full text-lg" onClick={replay}>🔁 Rejouer</button>
        <div className="flex gap-2">
          <button className="btn-soft flex-1 text-sm" onClick={() => setOpen(false)}>Admirer le puzzle</button>
          {room.players.find((p) => p.id === room.you)?.isHost && (
            <button className="btn-soft flex-1 text-sm" onClick={() => socket.emit('game:lobby')}>⚙️ Réglages</button>
          )}
        </div>
      </div>
    </div>
  );
}
