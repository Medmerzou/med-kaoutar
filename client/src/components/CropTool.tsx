import { useEffect, useRef, useState } from 'react';
import { canvasToBlob, loadImage } from '../lib/image';

const OUT = 1200;

/** Recadrage carré (format du puzzle) : glisser pour déplacer, pincer / molette / curseur pour zoomer. */
export default function CropTool({ file, onDone, onCancel }: { file: Blob; onDone: (b: Blob) => void; onCancel: () => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;
  const box = useRef<HTMLDivElement>(null);
  const [V, setV] = useState(300);
  const [zoom, setZoom] = useState(1); // 1 = l'image couvre juste le carré
  const [off, setOff] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number } | null>(null);

  useEffect(() => {
    const u = URL.createObjectURL(file);
    let alive = true;
    setUrl(u);
    loadImage(u, false)
      .then((i) => alive && setImg(i))
      .catch(() => alive && cancelRef.current());
    return () => {
      alive = false;
      URL.revokeObjectURL(u);
    };
  }, [file]);

  useEffect(() => {
    const measure = () => setV(Math.min(window.innerWidth - 48, 380, window.innerHeight - 260));
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const w = img?.naturalWidth ?? 1;
  const h = img?.naturalHeight ?? 1;
  const base = V / Math.min(w, h);
  const scale = base * zoom;
  const dw = w * scale;
  const dh = h * scale;

  const clamp = (o: { x: number; y: number }, s = scale) => ({
    x: Math.min(0, Math.max(V - w * s, o.x)),
    y: Math.min(0, Math.max(V - h * s, o.y)),
  });

  // centrer au chargement
  useEffect(() => {
    if (img) setOff(clamp({ x: (V - w * base) / 2, y: (V - h * base) / 2 }, base));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, V]);

  function setZoomAround(z: number) {
    const nz = Math.min(4, Math.max(1, z));
    const ns = base * nz;
    const cx = V / 2;
    const ix = (cx - off.x) / scale;
    const iy = (cx - off.y) / scale;
    setZoom(nz);
    setOff(clamp({ x: cx - ix * ns, y: cx - iy * ns }, ns));
  }

  function onDown(e: React.PointerEvent) {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom };
    }
  }
  function onMove(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      setZoomAround((pinch.current.z * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.d);
      return;
    }
    setOff((o) => clamp({ x: o.x + e.clientX - prev.x, y: o.y + e.clientY - prev.y }));
  }
  function onUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }

  async function validate() {
    if (!img) return;
    setBusy(true);
    const c = document.createElement('canvas');
    c.width = c.height = OUT;
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, -off.x / scale, -off.y / scale, V / scale, V / scale, 0, 0, OUT, OUT);
    try {
      onDone(await canvasToBlob(c));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="card w-full max-w-md space-y-4 p-5 text-center">
        <h2 className="text-xl font-black">Recadre ta photo</h2>
        <p className="text-sm opacity-70">Glisse pour déplacer, pince ou utilise le curseur pour zoomer.</p>
        <div
          ref={box}
          className="relative mx-auto touch-none overflow-hidden rounded-2xl bg-stone-200 dark:bg-stone-800"
          style={{ width: V, height: V }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onWheel={(e) => setZoomAround(zoom * Math.exp(-e.deltaY * 0.002))}
        >
          {img && url ? (
            <img src={url} alt="" draggable={false} className="pointer-events-none absolute max-w-none select-none" style={{ left: off.x, top: off.y, width: dw, height: dh }} />
          ) : (
            <div className="grid h-full place-items-center">Chargement…</div>
          )}
          <div className="pointer-events-none absolute inset-0 grid grid-cols-4 grid-rows-4">
            {Array.from({ length: 16 }, (_, i) => (
              <div key={i} className="border border-white/40" />
            ))}
          </div>
        </div>
        <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoomAround(Number(e.target.value))} className="w-full accent-orange-400" aria-label="Zoom" />
        <div className="flex gap-2">
          <button className="btn-soft flex-1" onClick={onCancel} disabled={busy}>Annuler</button>
          <button className="btn-primary flex-1" onClick={validate} disabled={!img || busy}>{busy ? 'Compression…' : 'Valider ✓'}</button>
        </div>
      </div>
    </div>
  );
}
