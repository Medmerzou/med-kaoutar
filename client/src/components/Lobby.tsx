import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DIFFICULTIES, type ChatMessage, type Profile, type RoomView, type Settings } from '../../../shared/protocol';
import { emitAck, socket } from '../lib/socket';
import { play } from '../lib/sound';
import { ChatDock, PlayerChip } from './Chat';
import ImagePicker, { ImagePreview } from './ImagePicker';
import Toggles from './Toggles';

interface Props {
  room: RoomView;
  profile: Profile;
  messages: ChatMessage[];
  bubbles: Record<string, ChatMessage>;
  mutedOther: boolean;
  setMutedOther: (v: boolean) => void;
}

function InviteCard({ code }: { code: string }) {
  const link = `${location.origin}/salle/${code}`;
  const [copied, setCopied] = useState(false);

  async function share() {
    play('click');
    const text = `Viens faire un puzzle avec moi sur Med & Kaoutar 🧩 Code : ${code}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Med & Kaoutar', text, url: link });
        return;
      } catch {
        /* annulé : on copie */
      }
    }
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      window.prompt('Copie ce lien :', link);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="card p-5 text-center">
      <p className="text-sm font-bold opacity-60">Code de la salle</p>
      <p className="my-1 font-mono text-4xl font-black tracking-[0.25em] text-orange-500 select-all">{code}</p>
      <button className="btn-primary mt-2 w-full" onClick={share}>
        {copied ? '✅ Lien copié !' : '🔗 Inviter (partager le lien)'}
      </button>
    </div>
  );
}

const Seg = <T extends string | number>({ value, options, onChange, disabled }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; disabled: boolean }) => (
  <div className="flex flex-wrap gap-1.5">
    {options.map((o) => (
      <button key={String(o.v)} disabled={disabled} className={`${o.v === value ? 'chip-on' : 'chip-off'} disabled:cursor-default`} onClick={() => onChange(o.v)}>
        {o.label}
      </button>
    ))}
  </div>
);

function Switch({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled: boolean; label: string }) {
  return (
    <button disabled={disabled} onClick={() => onChange(!on)} className="flex w-full items-center justify-between gap-3 py-1 text-left font-bold disabled:cursor-default">
      <span>{label}</span>
      <span className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-orange-400' : 'bg-stone-300 dark:bg-stone-600'}`}>
        <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-6' : 'left-1'}`} />
      </span>
    </button>
  );
}

export default function Lobby({ room, profile, messages, bubbles, mutedOther, setMutedOther }: Props) {
  const me = room.players.find((p) => p.id === room.you);
  const other = room.players.find((p) => p.id !== room.you);
  const host = room.players.find((p) => p.isHost);
  const isHost = !!me?.isHost;
  const s = room.settings;
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const update = (patch: Partial<Settings>) => {
    play('click');
    socket.emit('settings:update', patch);
  };

  async function start() {
    setStarting(true);
    setError(null);
    const res = await emitAck('game:start');
    setStarting(false);
    if (!res.ok) setError(res.error);
  }

  const otherConnected = !!other?.connected;
  const canStart = isHost && !!s.image && (s.mode === 'coop' || otherConnected);

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pt-3 pb-10">
      <div className="flex items-center justify-between">
        <Link to="/" className="btn-ghost -ml-3">← Accueil</Link>
        <Toggles />
      </div>

      <InviteCard code={room.code} />

      <div className="card grid grid-cols-2 gap-3 p-4">
        <PlayerChip p={me} me bubble={me && bubbles[me.id]} />
        <PlayerChip p={other} me={false} bubble={other && bubbles[other.id]} />
      </div>

      <div className="card p-4">
        <ChatDock messages={messages} players={room.players} me={room.you} mutedOther={mutedOther} setMutedOther={setMutedOther} />
      </div>

      <section className="card space-y-4 p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-black">Réglages de la partie</h2>
          {!isHost && <span className="text-xs font-bold opacity-60">choisis par {host?.name ?? 'le créateur'}</span>}
        </div>
        <div>
          <p className="mb-1.5 text-sm font-bold opacity-70">Mode de jeu</p>
          <Seg
            disabled={!isHost}
            value={s.mode}
            onChange={(mode) => update({ mode })}
            options={[
              { v: 'coop', label: '🤝 Coopératif' },
              { v: 'race', label: '🏁 Course' },
            ]}
          />
          <p className="mt-1.5 text-xs opacity-60">
            {s.mode === 'coop' ? 'Vous assemblez le même puzzle ensemble, en direct.' : 'Chacun son plateau : le premier qui termine gagne !'}
          </p>
        </div>
        <div>
          <p className="mb-1.5 text-sm font-bold opacity-70">Difficulté</p>
          <Seg disabled={!isHost} value={s.pieces} onChange={(pieces) => update({ pieces })} options={DIFFICULTIES.map((d) => ({ v: d, label: `${d} pièces` }))} />
        </div>
        <div className="divide-y divide-black/5 dark:divide-white/5">
          <Switch disabled={!isHost} on={s.rotation} onChange={(rotation) => update({ rotation })} label="🔄 Rotation des pièces (toucher pour tourner)" />
          <Switch disabled={!isHost} on={s.preview} onChange={(preview) => update({ preview })} label="👀 Aperçu de l'image modèle" />
        </div>
        <div>
          <p className="mb-1.5 text-sm font-bold opacity-70">Image du puzzle</p>
          {isHost ? (
            <ImagePicker code={room.code} profile={profile} image={s.image} />
          ) : (
            <div className="flex items-center gap-4">
              <ImagePreview image={s.image} size="h-28 w-28" />
              <p className="text-sm opacity-70">{s.image ? 'Image choisie ✓' : `${host?.name ?? 'Le créateur'} choisit l'image…`}</p>
            </div>
          )}
        </div>
      </section>

      {error && <p className="rounded-xl bg-red-50 p-3 text-center text-sm font-bold text-red-600 dark:bg-red-950/40 dark:text-red-300">{error}</p>}

      {isHost ? (
        <div className="sticky bottom-3 z-10">
          <button className="btn-primary w-full py-4 text-lg" disabled={!canStart || starting} onClick={start}>
            {starting ? 'Lancement…' : !s.image ? 'Choisis une image pour commencer' : s.mode === 'race' && !otherConnected ? 'En attente de ton adversaire…' : otherConnected ? '🚀 Lancer la partie' : '🚀 Commencer (l’autre pourra nous rejoindre)'}
          </button>
        </div>
      ) : (
        <p className="text-center font-bold opacity-70">En attente que {host?.name ?? 'le créateur'} lance la partie…</p>
      )}
    </div>
  );
}
