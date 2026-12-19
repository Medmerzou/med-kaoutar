export const SERVER_URL = (import.meta.env.VITE_SERVER_URL ?? '').replace(/\/$/, '');

/** Transforme une URL relative du serveur (/api/..., /gallery/...) en URL absolue si besoin. */
export function serverUrl(url: string): string {
  return /^https?:|^blob:|^data:/.test(url) ? url : SERVER_URL + url;
}
