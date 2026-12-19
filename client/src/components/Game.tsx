import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ChatMessage, GameView, PieceTuple, RoomView } from '../../../shared/protocol';
import { serverUrl } from '../lib/config';
import { PuzzleEngine } from '../lib/engine';
import { loadImage, squareCanvas } from '../lib/image';
import { emitAck, socket } from '../lib/socket';
import { play } from '../lib/sound';
import { ChatDock, PlayerChip } from './Chat';
import Toggles from './Toggles';
import Victory from './Victory';

interface Props {
  room: RoomView;
  connected: boolean;
  serverNow: () => number;
  syncToken: number;
  messages: ChatMessage[];
  bubbles: Record<string, ChatMessage>;
  mutedOther: boolean;
  setMutedOther: (v: boolean) => void;
}

export function formatTime(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

function Timer({ game, serverNow }: { game: GameView; serverNow: () => number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (game.finishedAt) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [game.finishedAt]);
  return <span className="font-mono tabular-nums">{formatTime((game.finishedAt ?? serverNow()) - game.startedAt)}</span>;
}

function lockColors(room: RoomView, locks: Record<number, string>) {
  const m = new Map<number, string>();
  for (const [g, by] of Object.entries(locks)) {
    if (by === room.you) continue;
    const p = room.players.find((x) => x.id === by);
    m.set(Number(g), p?.color ?? '#999');
  }
  return m;
}

export default function Game({ room, connected, serverNow, syncToken, messages, bubbles, mutedOther, setMutedOther }: Props) {
  const game = room.game!;
  const navigate = useNavigate();
  const container = useRef<HTMLDivElement>(null);
  const engine = useRef<PuzzleEngine | null>(null);
  const roomRef = useRef(room);
  roomRef.current = room;
  const [ready, setReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [stats, setStats] = useState({ progress: game.progress, moves: game.moves });
  const [showPreview, setShowPreview] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const me = room.players.find((p) => p.id === room.you);
  const other = room.players.find((p) => p.id !== room.you);
  const total = game.n * game.n;
  const coop = game.mode === 'coop';

  useEffect(() => setStats({ progress: game.progress, moves: game.moves }), [game.id, game.progress, game.moves]);

  // Création du moteur à chaque nouvelle partie
  useEffect(() => {
    let cancelled = false;
    let eng: PuzzleEngine | null = null;
    setReady(false);
    setLoadError(null);
    loadImage(serverUrl(game.imageUrl))
      .then((img) => {
        if (cancelled || !container.current) return;
        const r = roomRef.current;
        const g = r.game!;
        const isCoop = g.mode === 'coop';
        eng = new PuzzleEngine({
          container: container.current,
          n: g.n,
          seed: g.seed,
          rotation: g.rotation,
          image: squareCanvas(img, 1200),
          board: g.board,
          myColor: r.players.find((p) => p.id === r.you)?.color ?? '#f97316',
          locks: lockColors(r, g.locks),
          onGrab: async (grp) => {
            play('grab');
            if (!isCoop) return true;
            const res = await emitAck('piece:grab', { g: grp });
            return res.ok;
          },
          onMove: (grp, id, x, y) => {
            if (isCoop) socket.volatile.emit('piece:move', { g: grp, id, x, y });
          },
          onDrop: (pieces, info) => {
            socket.emit('piece:patch', { pieces, moved: info.moved, release: info.release });
            if (info.snapped) play('snap');
            else if (info.moved) play('drop');
          },
        });
        engine.current = eng;
        if (import.meta.env.DEV) (window as unknown as { __mkEngine: PuzzleEngine }).__mkEngine = eng;
        setReady(true);
      })
      .catch(() => !cancelled && setLoadError("Impossible de charger l'image du puzzle (elle a peut-être expiré)."));
    return () => {
      cancelled = true;
      eng?.destroy();
      engine.current = null;
    };
  }, [game.id, game.imageUrl]);

  // Événements temps réel
  useEffect(() => {
    const colorOf = (id: string) => roomRef.current.players.find((p) => p.id === id)?.color ?? '#999';
    const onPatch = (d: { pieces: PieceTuple[] }) => engine.current?.applyTuples(d.pieces);
    const onMove = (d: { g: number; id: number; x: number; y: number }) => engine.current?.remoteMove(d.g, d.id, d.x, d.y);
    const onLock = (d: { g: number; by: string | null }) => engine.current?.setLock(d.g, d.by && d.by !== roomRef.current.you ? colorOf(d.by) : null);
    const onProgress = (d: { progress: Record<string, number>; moves: Record<string, number> }) => setStats(d);
    socket.on('piece:patch', onPatch);
    socket.on('piece:move', onMove);
    socket.on('piece:lock', onLock);
    socket.on('progress', onProgress);
    return () => {
      socket.off('piece:patch', onPatch);
      socket.off('piece:move', onMove);
      socket.off('piece:lock', onLock);
      socket.off('progress', onProgress);
    };
  }, []);

  // Resynchronisation complète après une reconnexion
  useEffect(() => {
    const g = roomRef.current.game;
    if (g && engine.current) engine.current.sync(g.board, lockColors(roomRef.current, g.locks));
  }, [syncToken]);

  const progressOf = (pid?: string) => (pid ? (coop ? stats.progress.shared : stats.progress[pid]) ?? 0 : 0) / total;
  const myMoves = stats.moves[room.you] ?? 0;
  const allMoves = Object.values(stats.moves).reduce((a, b) => a + b, 0);
  const placedCount = coop ? stats.progress.shared ?? 0 : stats.progress[room.you] ?? 0;

  const chat = <ChatDock messages={messages} players={room.players} me={room.you} mutedOther={mutedOther} setMutedOther={setMutedOther} vertical />;

  return (
    <div className="flex h-dvh flex-col overflow-hidden lg:flex-row">
      <div className="flex min-h-0 flex-1 flex-col">
        {/* En-tête : joueurs, chrono, coups */}
        <header className="z-20 flex items-center gap-2 bg-white/70 px-3 py-2 shadow-sm backdrop-blur dark:bg-stone-900/70">
          <div className="min-w-0 flex-1">
            <PlayerChip p={me} me bubble={me && bubbles[me.id]} progress={coop ? undefined : progressOf(me?.id)} />
          </div>
          <div className="shrink-0 text-center leading-tight">
            <div className="text-lg font-black">
              ⏱ <Timer game={game} serverNow={serverNow} />
            </div>
            <div className="text-[11px] font-bold opacity-60">
              {coop ? `${allMoves} coups · ${placedCount}/${total}` : `${myMoves} coups`}
            </div>
          </div>
          <div className="flex min-w-0 flex-1 justify-end">
            <PlayerChip p={other} me={false} compact bubble={other && bubbles[other.id]} progress={coop || !other ? undefined : progressOf(other.id)} />
          </div>
          <div className="relative">
            <button className="icon-btn" aria-label="Menu" onClick={() => setMenuOpen((v) => !v)}>⋯</button>
            {menuOpen && (
              <div className="card absolute top-12 right-0 z-40 w-60 space-y-2 p-3" onClick={(e) => e.stopPropagation()}>
                <Toggles />
                {me?.isHost && (
                  <button className="btn-soft w-full text-sm" onClick={() => socket.emit('game:lobby')}>⚙️ Retour aux réglages</button>
                )}
                <button className="btn-ghost w-full text-sm" onClick={() => navigate('/')}>🚪 Quitter (tu pourras revenir)</button>
              </div>
            )}
          </div>
        </header>

        {coop && (
          <div className="h-1.5 bg-black/5 dark:bg-white/10">
            <div className="h-full bg-gradient-to-r from-orange-300 to-pink-400 transition-all duration-500" style={{ width: `${progressOf(me?.id) * 100}%` }} />
          </div>
        )}

        {!connected && <div className="bg-amber-400 py-1 text-center text-sm font-bold text-amber-950">Connexion perdue… reconnexion en cours</div>}

        {/* Plateau */}
        <div className="relative min-h-0 flex-1" onPointerDown={() => menuOpen && setMenuOpen(false)}>
          <div ref={container} className="absolute inset-0 overflow-hidden select-none" />
          {!ready && !loadError && <div className="pointer-events-none absolute inset-0 grid place-items-center text-lg font-bold opacity-70">Découpage des pièces… ✂️</div>}
          {loadError && (
            <div className="absolute inset-0 grid place-items-center p-6 text-center">
              <div className="card space-y-3 p-5">
                <p className="font-bold">{loadError}</p>
                {me?.isHost && <button className="btn-primary" onClick={() => socket.emit('game:lobby')}>Choisir une autre image</button>}
              </div>
            </div>
          )}

          {showPreview && game.preview && (
            <button className="absolute top-3 left-3 z-20 w-32 overflow-hidden rounded-2xl shadow-xl ring-4 ring-white sm:w-44 dark:ring-stone-700" onClick={() => setShowPreview(false)} aria-label="Fermer l'aperçu">
              <img src={serverUrl(game.imageUrl)} alt="Modèle" className="aspect-square w-full object-cover" />
            </button>
          )}

          <div className="absolute right-3 bottom-3 z-20 flex flex-col gap-2">
            {game.preview && (
              <button className={`icon-btn ${showPreview ? 'ring-2 ring-orange-400' : ''}`} title="Aperçu de l'image" onClick={() => setShowPreview((v) => !v)}>🖼️</button>
            )}
            <button className="icon-btn" title="Zoomer" onClick={() => engine.current?.zoomBy(1.3)}>＋</button>
            <button className="icon-btn" title="Dézoomer" onClick={() => engine.current?.zoomBy(1 / 1.3)}>－</button>
            <button className="icon-btn" title="Voir le plateau" onClick={() => engine.current?.focusBoard()}>🧩</button>
            <button className="icon-btn" title="Tout voir" onClick={() => engine.current?.fit()}>⤢</button>
          </div>

          <button className="icon-btn absolute bottom-3 left-3 z-20 h-12 w-12 text-2xl lg:hidden" onClick={() => setChatOpen((v) => !v)} aria-label="Réactions">
            {chatOpen ? '✕' : '😀'}
          </button>
          {game.rotation && ready && (
            <p className="pointer-events-none absolute top-2 left-1/2 z-10 -translate-x-1/2 rounded-full bg-white/80 px-3 py-1 text-xs font-bold shadow dark:bg-stone-800/80">
              Touche une pièce pour la tourner 🔄
            </p>
          )}
        </div>

        {chatOpen && <div className="safe-bottom z-20 border-t border-black/5 bg-white/95 px-2 pt-2 lg:hidden dark:border-white/5 dark:bg-stone-900/95">{chat}</div>}
      </div>

      {/* Panneau latéral (grands écrans) */}
      <aside className="hidden w-80 shrink-0 flex-col gap-4 overflow-y-auto border-l border-black/5 bg-white/60 p-4 lg:flex dark:border-white/5 dark:bg-stone-900/60">
        <h2 className="text-xl font-black">
          {coop ? '🤝 Coopératif' : '🏁 Course'} · {total} pièces
        </h2>
        <div className="card space-y-3 p-4">
          <PlayerChip p={me} me progress={progressOf(me?.id)} />
          <PlayerChip p={other} me={false} progress={other ? progressOf(other.id) : undefined} />
        </div>
        <div className="card grid grid-cols-2 gap-2 p-4 text-center">
          <div>
            <div className="text-xs font-bold opacity-60">Temps</div>
            <div className="text-2xl font-black"><Timer game={game} serverNow={serverNow} /></div>
          </div>
          <div>
            <div className="text-xs font-bold opacity-60">{coop ? 'Coups (total)' : 'Mes coups'}</div>
            <div className="text-2xl font-black">{coop ? allMoves : myMoves}</div>
          </div>
        </div>
        <div className="card p-4">{chat}</div>
      </aside>

      {room.phase === 'finished' && <Victory room={room} />}
    </div>
  );
}
