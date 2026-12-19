import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useBubbles } from '../components/Chat';
import Game from '../components/Game';
import Lobby from '../components/Lobby';
import ProfileForm from '../components/ProfileForm';
import Toggles from '../components/Toggles';
import { useProfile } from '../lib/profile';
import { useRoom } from '../lib/useRoom';

export default function RoomPage() {
  const code = (useParams().code ?? '').toUpperCase();
  const [profile, setProfile] = useProfile();
  const [entered, setEntered] = useState(() => profile.name.trim().length > 0);
  const { room, error, connected, messages, serverNow, syncToken } = useRoom(code, entered ? profile : null);
  const [mutedOther, setMutedOther] = useState(false);
  const bubbles = useBubbles(messages, room?.you, mutedOther);

  if (!entered)
    return (
      <div className="mx-auto max-w-md space-y-4 px-4 pt-4">
        <div className="flex justify-end"><Toggles /></div>
        <div className="text-center">
          <div className="text-4xl">🧩</div>
          <h1 className="text-2xl font-black">On t'invite à jouer !</h1>
          <p className="opacity-70">Salle <b className="font-mono tracking-widest">{code}</b></p>
        </div>
        <div className="card space-y-5 p-5">
          <ProfileForm profile={profile} onChange={setProfile} />
          <button className="btn-primary w-full text-lg" disabled={!profile.name.trim()} onClick={() => setEntered(true)}>
            Entrer dans la salle
          </button>
        </div>
      </div>
    );

  if (error)
    return (
      <div className="mx-auto max-w-md px-4 pt-20 text-center">
        <div className="card space-y-4 p-6">
          <div className="text-5xl">🙈</div>
          <p className="text-lg font-bold">{error}</p>
          <Link to="/" className="btn-primary">Retour à l'accueil</Link>
        </div>
      </div>
    );

  if (!room)
    return <div className="grid h-full place-items-center text-lg font-bold opacity-70">{connected ? 'Entrée dans la salle…' : 'Connexion au serveur…'}</div>;

  if (room.phase === 'lobby' || !room.game)
    return <Lobby room={room} profile={profile} messages={messages} bubbles={bubbles} mutedOther={mutedOther} setMutedOther={setMutedOther} />;

  return (
    <Game
      room={room}
      connected={connected}
      serverNow={serverNow}
      syncToken={syncToken}
      messages={messages}
      bubbles={bubbles}
      mutedOther={mutedOther}
      setMutedOther={setMutedOther}
    />
  );
}
