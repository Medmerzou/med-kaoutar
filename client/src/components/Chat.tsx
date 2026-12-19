import { useEffect, useRef, useState } from 'react';
import { PHRASES, REACTIONS, CHAT_COOLDOWN_MS, type ChatMessage, type PublicPlayer } from '../../../shared/protocol';
import { emitAck } from '../lib/socket';
import { play } from '../lib/sound';

export function msgText(m: ChatMessage): string {
  return m.kind === 'emoji' ? REACTIONS[m.index] : PHRASES[m.index];
}

/** Bulles visibles quelques secondes par joueur + son à la réception. */
export function useBubbles(messages: ChatMessage[], me: string | undefined, mutedOther: boolean) {
  const [bubbles, setBubbles] = useState<Record<string, ChatMessage>>({});
  const seen = useRef(new Set<string>());
  useEffect(() => {
    for (const m of messages) {
      if (seen.current.has(m.id)) continue;
      seen.current.add(m.id);
      if (m.from !== me && mutedOther) continue;
      if (m.from !== me) play('msg');
      setBubbles((b) => ({ ...b, [m.from]: m }));
      setTimeout(() => setBubbles((b) => (b[m.from]?.id === m.id ? Object.fromEntries(Object.entries(b).filter(([k]) => k !== m.from)) : b)), 3500);
    }
  }, [messages, me, mutedOther]);
  return bubbles;
}

export function Bubble({ m, side = 'bottom' }: { m: ChatMessage; side?: 'bottom' | 'top' }) {
  const isEmoji = m.kind === 'emoji';
  return (
    <div
      key={m.id}
      className={`bubble pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-2xl bg-white px-3 py-1.5 font-extrabold text-ink shadow-lg dark:bg-stone-100 ${
        side === 'bottom' ? 'top-full mt-2' : 'bottom-full mb-2'
      } ${isEmoji ? 'text-3xl' : 'text-sm'}`}
    >
      {msgText(m)}
    </div>
  );
}

export function PlayerChip({ p, me, bubble, progress, compact }: { p?: PublicPlayer; me: boolean; bubble?: ChatMessage; progress?: number; compact?: boolean }) {
  if (!p)
    return (
      <div className="flex items-center gap-2 opacity-70">
        <span className="grid h-10 w-10 place-items-center rounded-full border-2 border-dashed border-current text-lg">?</span>
        {!compact && (
          <span className="text-sm font-bold">
            En attente de l'autre joueur<span className="waiting-dot">.</span><span className="waiting-dot [animation-delay:.2s]">.</span><span className="waiting-dot [animation-delay:.4s]">.</span>
          </span>
        )}
      </div>
    );
  return (
    <div className="relative flex min-w-0 items-center gap-2">
      <div className="relative shrink-0">
        <span className="grid h-10 w-10 place-items-center rounded-full text-xl" style={{ background: p.color + '30', boxShadow: `0 0 0 3px ${p.color}` }}>
          {p.avatar}
        </span>
        <span
          className={`absolute -right-0.5 -bottom-0.5 h-3.5 w-3.5 rounded-full border-2 border-white dark:border-stone-800 ${p.connected ? 'bg-green-400' : 'bg-stone-400'}`}
          title={p.connected ? 'Connecté' : 'Déconnecté'}
        />
        {bubble && <Bubble key={bubble.id} m={bubble} />}
      </div>
      <div className="min-w-0">
        <div className="truncate text-sm font-extrabold leading-tight">
          {p.name} {me && <span className="font-semibold opacity-50">(toi)</span>}
        </div>
        {progress !== undefined ? (
          <div className="mt-1 h-2 w-20 overflow-hidden rounded-full bg-black/10 dark:bg-white/10 sm:w-28">
            <div className="h-full rounded-full transition-all duration-300" style={{ width: `${Math.round(progress * 100)}%`, background: p.color }} />
          </div>
        ) : (
          <div className="text-xs font-semibold opacity-60">{p.connected ? 'connecté' : 'déconnecté — peut revenir'}</div>
        )}
      </div>
    </div>
  );
}

export function ChatDock({
  messages,
  players,
  me,
  mutedOther,
  setMutedOther,
  vertical,
}: {
  messages: ChatMessage[];
  players: PublicPlayer[];
  me: string;
  mutedOther: boolean;
  setMutedOther: (v: boolean) => void;
  vertical?: boolean;
}) {
  const [tab, setTab] = useState<'emoji' | 'phrase' | 'history' | null>(vertical ? 'phrase' : null);
  const [cooldown, setCooldown] = useState(false);
  const [hint, setHint] = useState<string | null>(null);

  async function send(kind: 'emoji' | 'phrase', index: number) {
    if (cooldown) return;
    setCooldown(true);
    setTimeout(() => setCooldown(false), CHAT_COOLDOWN_MS);
    const res = await emitAck('chat:send', { kind, index });
    if (!res.ok) {
      setHint(res.error);
      setTimeout(() => setHint(null), 1500);
    }
  }

  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const visible = messages.filter((m) => !(mutedOther && m.from !== me));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap justify-center gap-1">
        {REACTIONS.map((e, i) => (
          <button key={e} disabled={cooldown} onClick={() => send('emoji', i)} className="grid h-10 w-10 place-items-center rounded-xl text-2xl transition hover:bg-orange-100 active:scale-75 disabled:opacity-40 dark:hover:bg-stone-700">
            {e}
          </button>
        ))}
      </div>
      <div className="flex items-center justify-center gap-1 text-sm">
        <button className={tab === 'phrase' ? 'chip-on' : 'chip-off'} onClick={() => setTab(tab === 'phrase' ? null : 'phrase')}>💬 Messages</button>
        <button className={tab === 'history' ? 'chip-on' : 'chip-off'} onClick={() => setTab(tab === 'history' ? null : 'history')}>🕘 Historique</button>
        <button className={mutedOther ? 'chip-on' : 'chip-off'} onClick={() => setMutedOther(!mutedOther)} title="Couper les réactions de l'autre joueur">
          {mutedOther ? '🔕 Coupé' : '🔔'}
        </button>
      </div>
      {hint && <p className="text-center text-xs font-bold text-orange-600">{hint}</p>}
      {tab === 'phrase' && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {PHRASES.map((p, i) => (
            <button key={p} disabled={cooldown} onClick={() => send('phrase', i)} className="rounded-full bg-orange-100 px-3 py-1.5 text-sm font-extrabold text-orange-900 transition active:scale-90 disabled:opacity-40 dark:bg-stone-700 dark:text-orange-100">
              {p}
            </button>
          ))}
        </div>
      )}
      {tab === 'history' && (
        <ul className="max-h-40 space-y-1 overflow-y-auto rounded-2xl bg-black/5 p-2 text-sm dark:bg-white/5">
          {visible.length === 0 && <li className="text-center opacity-50">Pas encore de messages</li>}
          {[...visible].reverse().map((m) => {
            const p = byId[m.from];
            return (
              <li key={m.id} className="flex items-center gap-2">
                <span>{p?.avatar ?? '❔'}</span>
                <span className="font-bold" style={{ color: p?.color }}>{p?.name ?? '?'}</span>
                <span className={m.kind === 'emoji' ? 'text-lg' : 'font-semibold'}>{msgText(m)}</span>
                <span className="ml-auto text-xs opacity-40">{new Date(m.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
