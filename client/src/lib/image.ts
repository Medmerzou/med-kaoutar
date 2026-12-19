import { MAX_UPLOAD_BYTES } from '../../../shared/protocol';

export const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

export function validateFile(file: File): string | null {
  if (!ACCEPTED.includes(file.type)) return 'Format non pris en charge : choisis une image JPG, PNG ou WEBP.';
  if (file.size > MAX_UPLOAD_BYTES) return 'Image trop lourde : 10 Mo maximum.';
  return null;
}

export function loadImage(src: string, crossOrigin = true): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Impossible de charger l'image."));
    img.src = src;
  });
}

/** Encode un canvas en WEBP (ou JPEG si le navigateur ne sait pas faire du WEBP). */
export async function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  const attempt = (type: string, q: number) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, q));
  const webp = await attempt('image/webp', 0.85);
  if (webp && webp.type === 'image/webp') return webp;
  const jpg = await attempt('image/jpeg', 0.85);
  if (!jpg) throw new Error("Impossible de compresser l'image.");
  return jpg;
}

/** Image carrée de taille fixe (recadrage centré) utilisée comme source du puzzle. */
export function squareCanvas(img: HTMLImageElement, size = 1200): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const side = Math.min(w, h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, size, size);
  return c;
}
