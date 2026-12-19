// Types et constantes partagés entre le client et le serveur.

export const AVATARS = ['🦊', '🐼', '🐱', '🐶', '🐸', '🦁', '🐵', '🐰', '🐯', '🦄', '🐙', '🐢', '🌸', '⭐', '🍉', '🚀'] as const;
export const COLORS = ['#f97316', '#ec4899', '#8b5cf6', '#3b82f6', '#14b8a6', '#22c55e', '#eab308', '#ef4444'] as const;

export const REACTIONS = ['👍', '😂', '😮', '😍', '🔥', '👏', '🤔', '😅', '🎉', '❤️'] as const;
export const PHRASES = [
  'Pchaaaakh',
  'Bera3niii !',
  'Sle9 rassek',
  'Kalakh',
  'Wééék Wééék !',
  'Chdiida',
  'kanjotémak',
] as const;

export const DIFFICULTIES = [16, 36, 64, 100] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export type Mode = 'coop' | 'race';
export type Phase = 'lobby' | 'playing' | 'finished';

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;
export const IMAGE_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const CHAT_COOLDOWN_MS = 1000;

/** Profil local (le playerId reste secret : il sert à se reconnecter). */
export interface Profile {
  playerId: string;
  name: string;
  avatar: string;
  color: string;
}

/** Joueur tel que vu par les autres (identifiant public uniquement). */
export interface PublicPlayer {
  id: string;
  name: string;
  avatar: string;
  color: string;
  connected: boolean;
  isHost: boolean;
}

export interface ImageRef {
  kind: 'upload' | 'gallery';
  url: string;
  /** Date d'expiration (images téléversées uniquement). */
  expiresAt?: number;
}

export interface Settings {
  mode: Mode;
  pieces: Difficulty;
  rotation: boolean;
  preview: boolean;
  image: ImageRef | null;
}

/** État d'une pièce : position (coin haut-gauche de la case), rotation, groupe, posée sur le plateau. */
export interface PieceState {
  x: number;
  y: number;
  r: number;
  g: number;
  p: boolean;
}

/** Format compact envoyé sur le réseau : [id, x, y, r, g, p(0|1)] */
export type PieceTuple = [number, number, number, number, number, number];

export interface GameView {
  id: number;
  mode: Mode;
  n: number;
  seed: number;
  rotation: boolean;
  preview: boolean;
  imageUrl: string;
  startedAt: number;
  finishedAt: number | null;
  winnerId: string | null;
  /** Coopératif : plateau commun. Course : mon propre plateau. */
  board: PieceState[];
  /** groupe -> id public du joueur qui le tient */
  locks: Record<number, string>;
  progress: Record<string, number>;
  moves: Record<string, number>;
}

export interface RoomView {
  code: string;
  you: string;
  players: PublicPlayer[];
  settings: Settings;
  phase: Phase;
  game: GameView | null;
  serverNow: number;
}

export interface ChatMessage {
  id: string;
  from: string;
  kind: 'emoji' | 'phrase';
  index: number;
  at: number;
}

export type Ack<T = object> = (res: ({ ok: true } & T) | { ok: false; error: string }) => void;

// ---- Géométrie du monde (unités virtuelles, identiques pour les deux joueurs) ----
export const BOARD_SIZE = 1000;
export const WORLD = { minX: -60, minY: -60, maxX: 1060, maxY: 1900 };
export const TRAY = { x0: -40, x1: 1040, y0: 1060, y1: 1880 };

export function pieceToTuple(id: number, s: PieceState): PieceTuple {
  return [id, Math.round(s.x * 10) / 10, Math.round(s.y * 10) / 10, s.r, s.g, s.p ? 1 : 0];
}
