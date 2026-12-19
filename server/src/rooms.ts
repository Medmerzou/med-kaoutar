import crypto from 'node:crypto';
import {
  AVATARS,
  BOARD_SIZE,
  COLORS,
  DIFFICULTIES,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  TRAY,
  type GameView,
  type Mode,
  type PieceState,
  type Profile,
  type PublicPlayer,
  type RoomView,
  type Settings,
} from '../../shared/protocol';

export interface ServerPlayer {
  secret: string; // playerId privé (localStorage du joueur)
  id: string; // identifiant public
  name: string;
  avatar: string;
  color: string;
  sockets: Set<string>;
  lastChat: number;
}

export interface ServerGame {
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
  boards: Map<string, PieceState[]>; // 'shared' en coop, id public en course
  locks: Map<number, string>;
  moves: Record<string, number>;
}

export interface UploadedImage {
  token: string;
  file: string;
  createdAt: number;
}

export interface Room {
  code: string;
  createdAt: number;
  lastActive: number;
  players: ServerPlayer[];
  hostId: string;
  settings: Settings;
  phase: 'lobby' | 'playing' | 'finished';
  game: ServerGame | null;
  image: UploadedImage | null;
  gameCounter: number;
}

export const rooms = new Map<string, Room>();

export function randomCode(): string {
  let code = '';
  do {
    code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[crypto.randomInt(ROOM_CODE_ALPHABET.length)];
  } while (rooms.has(code));
  return code;
}

export function publicId(): string {
  return crypto.randomBytes(6).toString('hex');
}

export function sanitizeProfile(raw: unknown): Profile | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.playerId !== 'string' || !/^[a-zA-Z0-9-]{16,64}$/.test(p.playerId)) return null;
  const name = typeof p.name === 'string' ? p.name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16) : '';
  if (!name) return null;
  const avatar = (AVATARS as readonly string[]).includes(p.avatar as string) ? (p.avatar as string) : AVATARS[0];
  const color = (COLORS as readonly string[]).includes(p.color as string) ? (p.color as string) : COLORS[0];
  return { playerId: p.playerId, name, avatar, color };
}

export function createRoom(): Room {
  const now = Date.now();
  const room: Room = {
    code: randomCode(),
    createdAt: now,
    lastActive: now,
    players: [],
    hostId: '',
    settings: { mode: 'coop', pieces: 36, rotation: false, preview: true, image: null },
    phase: 'lobby',
    game: null,
    image: null,
    gameCounter: 0,
  };
  rooms.set(room.code, room);
  return room;
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Disperse les pièces dans la zone de pièces en vrac (sous le plateau). */
export function scatter(n: number, rotation: boolean): PieceState[] {
  const total = n * n;
  const s = BOARD_SIZE / n;
  const w = TRAY.x1 - TRAY.x0 - s;
  const h = TRAY.y1 - TRAY.y0 - s;
  const cols = Math.max(1, Math.round(Math.sqrt((total * w) / h)));
  const rows = Math.ceil(total / cols);
  const cells = shuffle(Array.from({ length: cols * rows }, (_, i) => i)).slice(0, total);
  return cells.map((cell, id) => {
    const cx = cell % cols;
    const cy = Math.floor(cell / cols);
    const jx = (Math.random() - 0.5) * (w / cols) * 0.5;
    const jy = (Math.random() - 0.5) * (h / rows) * 0.5;
    return {
      x: TRAY.x0 + (cols === 1 ? w / 2 : (cx / (cols - 1)) * w) + jx * (cols === 1 ? 0 : 1),
      y: TRAY.y0 + (rows === 1 ? h / 2 : (cy / (rows - 1)) * h) + jy * (rows === 1 ? 0 : 1),
      r: rotation ? [0, 90, 180, 270][crypto.randomInt(4)] : 0,
      g: id,
      p: false,
    };
  });
}

export function startGame(room: Room): void {
  const s = room.settings;
  if (!s.image) throw new Error('Choisis une image avant de lancer la partie.');
  if (!DIFFICULTIES.includes(s.pieces)) throw new Error('Difficulté invalide.');
  const n = Math.round(Math.sqrt(s.pieces));
  const layout = scatter(n, s.rotation);
  const boards = new Map<string, PieceState[]>();
  if (s.mode === 'coop') boards.set('shared', layout);
  else for (const p of room.players) boards.set(p.id, layout.map((x) => ({ ...x })));
  room.gameCounter += 1;
  room.game = {
    id: room.gameCounter,
    mode: s.mode,
    n,
    seed: crypto.randomInt(1, 2 ** 31 - 1),
    rotation: s.rotation,
    preview: s.preview,
    imageUrl: s.image.url,
    startedAt: Date.now(),
    finishedAt: null,
    winnerId: null,
    boards,
    locks: new Map(),
    moves: Object.fromEntries(room.players.map((p) => [p.id, 0])),
  };
  room.phase = 'playing';
}

export function boardKey(game: ServerGame, playerId: string): string {
  return game.mode === 'coop' ? 'shared' : playerId;
}

export function getBoard(game: ServerGame, playerId: string): PieceState[] {
  const key = boardKey(game, playerId);
  let board = game.boards.get(key);
  if (!board) {
    // Joueur arrivé en cours de course : il reçoit une copie neuve du plateau de départ.
    board = scatter(game.n, game.rotation);
    game.boards.set(key, board);
    game.moves[playerId] ??= 0;
  }
  return board;
}

export function progressOf(game: ServerGame): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, board] of game.boards) out[key] = board.filter((p) => p.p).length;
  return out;
}

export function toPublic(room: Room, p: ServerPlayer): PublicPlayer {
  return { id: p.id, name: p.name, avatar: p.avatar, color: p.color, connected: p.sockets.size > 0, isHost: p.id === room.hostId };
}

export function viewFor(room: Room, player: ServerPlayer): RoomView {
  const g = room.game;
  let game: GameView | null = null;
  if (g) {
    game = {
      id: g.id,
      mode: g.mode,
      n: g.n,
      seed: g.seed,
      rotation: g.rotation,
      preview: g.preview,
      imageUrl: g.imageUrl,
      startedAt: g.startedAt,
      finishedAt: g.finishedAt,
      winnerId: g.winnerId,
      board: getBoard(g, player.id),
      locks: Object.fromEntries(g.locks),
      progress: progressOf(g),
      moves: g.moves,
    };
  }
  return {
    code: room.code,
    you: player.id,
    players: room.players.map((p) => toPublic(room, p)),
    settings: room.settings,
    phase: room.phase,
    game,
    serverNow: Date.now(),
  };
}
