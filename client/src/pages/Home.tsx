import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Footer from '../components/Footer';
import ProfileForm from '../components/ProfileForm';
import Toggles from '../components/Toggles';
import { useProfile } from '../lib/profile';
import { emitAck } from '../lib/socket';
import { play } from '../lib/sound';
import { ROOM_CODE_LENGTH } from '../../../shared/protocol';

export default function Home() {
  const [profile, setProfile] = useProfile();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const nameOk = profile.name.trim().length > 0;

  async function create() {
    if (!nameOk) return setError("Choisis d'abord un pseudo 🙂");
    play('click');
    setBusy(true);
    setError(null);
    const res = await emitAck<{ code: string }>('room:create', profile);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    navigate(`/salle/${res.code}`);
  }

  function join(e: React.FormEvent) {
    e.preventDefault();
    if (!nameOk) return setError("Choisis d'abord un pseudo 🙂");
    const c = code.trim().toUpperCase();
    if (c.length !== ROOM_CODE_LENGTH) return setError(`Le code fait ${ROOM_CODE_LENGTH} caractères.`);
    play('click');
    navigate(`/salle/${c}`);
  }

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col px-4 pt-4">
      <div className="flex justify-end">
        <Toggles />
      </div>
      <header className="my-6 text-center">
        <div className="mb-2 text-5xl">🧩</div>
        <h1 className="text-4xl font-black tracking-tight">
          Med <span className="text-orange-400">&amp;</span> Kaoutar
        </h1>
        <p className="mt-2 font-semibold opacity-70">Des puzzles à deux, en temps réel, avec vos photos.</p>
      </header>

      <section className="card space-y-5 p-5">
        <ProfileForm profile={profile} onChange={setProfile} />
        <button className="btn-primary w-full text-lg" onClick={create} disabled={busy}>
          {busy ? 'Création…' : '✨ Créer une partie'}
        </button>
        <div className="flex items-center gap-3 text-xs font-bold uppercase opacity-50">
          <span className="h-px flex-1 bg-current" /> ou <span className="h-px flex-1 bg-current" />
        </div>
        <form onSubmit={join} className="flex gap-2">
          <input
            className="input text-center font-mono text-lg tracking-[0.3em] uppercase"
            placeholder="CODE"
            maxLength={ROOM_CODE_LENGTH}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))}
            autoCapitalize="characters"
            autoComplete="off"
          />
          <button className="btn-soft shrink-0" type="submit">Rejoindre</button>
        </form>
        {error && <p className="rounded-xl bg-red-50 p-3 text-center text-sm font-bold text-red-600 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
      </section>

      <section className="mt-6 grid grid-cols-3 gap-3 text-center text-sm font-semibold">
        <div className="card p-3"><div className="text-2xl">🤝</div>Coopératif</div>
        <div className="card p-3"><div className="text-2xl">🏁</div>Course</div>
        <div className="card p-3"><div className="text-2xl">📸</div>Vos photos</div>
      </section>
      <div className="flex-1" />
      <Footer />
    </div>
  );
}
