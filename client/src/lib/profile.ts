import { useCallback, useState } from 'react';
import { AVATARS, COLORS, type Profile } from '../../../shared/protocol';

const KEY = 'mk-profile';

function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function loadProfile(): Profile {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (raw && typeof raw.playerId === 'string') return { name: '', avatar: AVATARS[0], color: COLORS[0], ...raw };
  } catch {
    /* ignore */
  }
  const p: Profile = {
    playerId: randomId(),
    name: '',
    avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)],
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
  };
  localStorage.setItem(KEY, JSON.stringify(p));
  return p;
}

export function useProfile() {
  const [profile, setProfile] = useState<Profile>(loadProfile);
  const update = useCallback((patch: Partial<Profile>) => {
    setProfile((prev) => {
      const next = { ...prev, ...patch };
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  return [profile, update] as const;
}
