import { usePrefs } from '../lib/prefs';

export default function Toggles() {
  const prefs = usePrefs();
  return (
    <div className="flex gap-2">
      <button className="icon-btn" title={prefs.muted ? 'Activer le son' : 'Couper le son'} aria-label="Son" onClick={() => (prefs.muted = !prefs.muted)}>
        {prefs.muted ? '🔇' : '🔊'}
      </button>
      <button className="icon-btn" title="Mode clair / sombre" aria-label="Thème" onClick={() => (prefs.dark = !prefs.dark)}>
        {prefs.dark ? '☀️' : '🌙'}
      </button>
    </div>
  );
}
