import { useEffect, useMemo, useRef, useState } from 'react';
import type { ImageRef, Profile } from '../../../shared/protocol';
import { serverUrl } from '../lib/config';
import { ACCEPTED, validateFile } from '../lib/image';
import { listImages, removeImage, saveImage, type SavedImage } from '../lib/imageStore';
import { socket } from '../lib/socket';
import CropTool from './CropTool';

interface GalleryItem {
  category: string;
  name: string;
  url: string;
}

async function uploadBlob(code: string, profile: Profile, blob: Blob): Promise<string | null> {
  const fd = new FormData();
  const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
  fd.append('image', blob, `puzzle.${ext}`);
  try {
    const res = await fetch(serverUrl(`/api/rooms/${code}/image`), { method: 'POST', body: fd, headers: { 'x-player-id': profile.playerId } });
    if (!res.ok) return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Échec de l'envoi.";
    return null;
  } catch {
    return 'Connexion impossible avec le serveur.';
  }
}

export function ImagePreview({ image, size = 'h-40 w-40' }: { image: ImageRef | null; size?: string }) {
  if (!image)
    return <div className={`${size} grid place-items-center rounded-2xl border-2 border-dashed border-orange-200 text-4xl dark:border-stone-600`}>🖼️</div>;
  return <img src={serverUrl(image.url)} alt="Image du puzzle" className={`${size} rounded-2xl object-cover shadow-md`} />;
}

export default function ImagePicker({ code, profile, image }: { code: string; profile: Profile; image: ImageRef | null }) {
  const [tab, setTab] = useState<'gallery' | 'upload' | 'mine'>('upload');
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [mine, setMine] = useState<SavedImage[]>([]);
  const [crop, setCrop] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keep, setKeep] = useState(true);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch(serverUrl('/api/gallery'))
      .then((r) => r.json())
      .then(setGallery)
      .catch(() => setGallery([]));
    void listImages().then(setMine);
  }, []);

  const [mineUrls, setMineUrls] = useState<(SavedImage & { url: string })[]>([]);
  useEffect(() => {
    const list = mine.map((m) => ({ ...m, url: URL.createObjectURL(m.blob) }));
    setMineUrls(list);
    return () => list.forEach((m) => URL.revokeObjectURL(m.url));
  }, [mine]);

  const categories = useMemo(() => {
    const map = new Map<string, GalleryItem[]>();
    for (const g of gallery) map.set(g.category, [...(map.get(g.category) ?? []), g]);
    return [...map.entries()];
  }, [gallery]);

  async function send(blob: Blob, saveLocal: boolean) {
    setBusy(true);
    setError(null);
    const err = await uploadBlob(code, profile, blob);
    setBusy(false);
    if (err) return setError(err);
    if (saveLocal) {
      await saveImage(blob).catch(() => {});
      setMine(await listImages());
    }
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const err = validateFile(f);
    if (err) return setError(err);
    setError(null);
    setCrop(f);
  }

  async function deleteImage() {
    setBusy(true);
    await fetch(serverUrl(`/api/rooms/${code}/image`), { method: 'DELETE', headers: { 'x-player-id': profile.playerId } }).catch(() => {});
    setBusy(false);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-4">
        <ImagePreview image={image} size="h-28 w-28 shrink-0" />
        <div className="min-w-0 space-y-2 text-sm">
          {image ? (
            <>
              <p className="font-bold">{image.kind === 'upload' ? '📸 Ta photo' : '🖼️ Image de la galerie'}</p>
              {image.expiresAt && (
                <p className="opacity-70">
                  Supprimée automatiquement le {new Date(image.expiresAt).toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })} (24 h).
                </p>
              )}
              {image.kind === 'upload' && (
                <button className="chip-off text-red-600 dark:text-red-300" onClick={deleteImage} disabled={busy}>🗑️ Supprimer mon image</button>
              )}
            </>
          ) : (
            <p className="opacity-70">Choisis une photo ou une image de la galerie pour le puzzle.</p>
          )}
        </div>
      </div>

      <div className="flex gap-1">
        <button className={tab === 'upload' ? 'chip-on' : 'chip-off'} onClick={() => setTab('upload')}>📸 Ma photo</button>
        <button className={tab === 'mine' ? 'chip-on' : 'chip-off'} onClick={() => setTab('mine')}>💾 Mes images {mine.length ? `(${mine.length})` : ''}</button>
        <button className={tab === 'gallery' ? 'chip-on' : 'chip-off'} onClick={() => setTab('gallery')}>🎨 Galerie</button>
      </div>

      {tab === 'upload' && (
        <div className="space-y-2">
          <input ref={fileInput} type="file" accept={ACCEPTED.join(',')} className="hidden" onChange={onFile} />
          <button className="btn-soft w-full" onClick={() => fileInput.current?.click()} disabled={busy}>
            {busy ? 'Envoi en cours…' : '⬆️ Choisir une photo (JPG, PNG, WEBP · 10 Mo max)'}
          </button>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} className="h-4 w-4 accent-orange-400" />
            Garder aussi dans « Mes images » (sur cet appareil uniquement)
          </label>
        </div>
      )}

      {tab === 'mine' && (
        <div className="grid grid-cols-4 gap-2">
          {mineUrls.length === 0 && <p className="col-span-4 text-sm opacity-60">Aucune image enregistrée sur cet appareil.</p>}
          {mineUrls.map((m) => (
            <div key={m.id} className="relative">
              <button className="block w-full" onClick={() => send(m.blob, false)} disabled={busy}>
                <img src={m.url} alt="" className="aspect-square w-full rounded-xl object-cover shadow" />
              </button>
              <button
                className="absolute -top-1.5 -right-1.5 grid h-6 w-6 place-items-center rounded-full bg-white text-xs shadow dark:bg-stone-700"
                aria-label="Retirer de Mes images"
                onClick={async () => {
                  await removeImage(m.id);
                  setMine(await listImages());
                }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'gallery' && (
        <div className="space-y-3">
          {categories.length === 0 && <p className="text-sm opacity-60">La galerie est vide.</p>}
          {categories.map(([cat, items]) => (
            <div key={cat}>
              <p className="mb-1 text-xs font-extrabold tracking-wide uppercase opacity-60">{cat}</p>
              <div className="grid grid-cols-4 gap-2">
                {items.map((it) => (
                  <button
                    key={it.url}
                    title={it.name}
                    onClick={() => socket.emit('settings:update', { image: { kind: 'gallery', url: it.url } })}
                    className={`overflow-hidden rounded-xl shadow transition active:scale-95 ${image?.url === it.url ? 'ring-4 ring-orange-400' : ''}`}
                  >
                    <img src={serverUrl(it.url)} alt={it.name} loading="lazy" className="aspect-square w-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {error && <p className="rounded-xl bg-red-50 p-2 text-center text-sm font-bold text-red-600 dark:bg-red-950/40 dark:text-red-300">{error}</p>}

      {crop && (
        <CropTool
          file={crop}
          onCancel={() => setCrop(null)}
          onDone={(blob) => {
            setCrop(null);
            void send(blob, keep);
          }}
        />
      )}
    </div>
  );
}
