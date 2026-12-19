import { AVATARS, COLORS, type Profile } from '../../../shared/protocol';

export default function ProfileForm({ profile, onChange }: { profile: Profile; onChange: (p: Partial<Profile>) => void }) {
  return (
    <div className="space-y-4">
      <label className="block">
        <span className="mb-1 block text-sm font-bold opacity-70">Ton pseudo</span>
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-2xl shadow-inner" style={{ background: profile.color + '33', outline: `3px solid ${profile.color}` }}>
            {profile.avatar}
          </span>
          <input
            className="input"
            maxLength={16}
            placeholder="Ex. Med"
            value={profile.name}
            onChange={(e) => onChange({ name: e.target.value })}
            autoComplete="off"
          />
        </div>
      </label>
      <div>
        <span className="mb-1 block text-sm font-bold opacity-70">Ton avatar</span>
        <div className="grid grid-cols-8 gap-1.5">
          {AVATARS.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => onChange({ avatar: a })}
              className={`aspect-square rounded-xl text-xl transition active:scale-90 ${a === profile.avatar ? 'bg-orange-200 dark:bg-stone-600 scale-110' : 'bg-orange-50 dark:bg-stone-800'}`}
            >
              {a}
            </button>
          ))}
        </div>
      </div>
      <div>
        <span className="mb-1 block text-sm font-bold opacity-70">Ta couleur</span>
        <div className="flex flex-wrap gap-2">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Couleur ${c}`}
              onClick={() => onChange({ color: c })}
              className="h-9 w-9 rounded-full transition active:scale-90"
              style={{ background: c, boxShadow: c === profile.color ? `0 0 0 3px white, 0 0 0 6px ${c}` : undefined }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
