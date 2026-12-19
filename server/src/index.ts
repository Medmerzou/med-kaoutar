import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { Server, type Socket } from 'socket.io';
import {
  CHAT_COOLDOWN_MS,
  DIFFICULTIES,
  IMAGE_TTL_MS,
  MAX_UPLOAD_BYTES,
  PHRASES,
  REACTIONS,
  WORLD,
  type Ack,
  type ChatMessage,
  type PieceTuple,
  type Settings,
} from '../../shared/protocol';
import {

  createRoom,
  getBoard,
  progressOf,
  publicId,
  rooms,
  sanitizeProfile,
  startGame,
  viewFor,
  type Room,
  type ServerPlayer,
} from './rooms';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const UPLOAD_DIR = path.join(ROOT, 'uploads');
const GALLERY_DIR = path.join(ROOT, 'gallery');
const CLIENT_DIST = path.resolve(ROOT, '..', 'client', 'dist');
const portArg = process.argv.indexOf("--port");
const PORT = Number(portArg > 0 ? process.argv[portArg + 1] : process.env.PORT) || 3001;
const ORIGINS = (process.env.CLIENT_ORIGIN ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const ROOM_TTL_MS = 24 * 60 * 60 * 1000;

// Les salles vivent en mémoire : au démarrage, les anciennes images n'appartiennent plus à aucune salle.
fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(GALLERY_DIR, { recursive: true });

const app = express();
app.disable('x-powered-by');
const corsOptions = { origin: ORIGINS.length ? ORIGINS : true };
app.use(cors(corsOptions));
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});

const server = http.createServer(app);
const io = new Server(server, { cors: corsOptions, maxHttpBufferSize: 1e6 });

// ---------------------------------------------------------------- utilitaires
function touch(room: Room) {
  room.lastActive = Date.now();
}

function broadcastState(room: Room) {
  for (const p of room.players) {
    const view = viewFor(room, p);
    for (const sid of p.sockets) io.to(sid).emit('room:state', view);
  }
}

function playerOf(socket: Socket): { room: Room; player: ServerPlayer } | null {
  const { code, secret } = socket.data as { code?: string; secret?: string };
  if (!code || !secret) return null;
  const room = rooms.get(code);
  const player = room?.players.find((p) => p.secret === secret);
  if (!room || !player) return null;
  return { room, player };
}

function releaseLocksOf(room: Room, playerId: string) {
  const game = room.game;
  if (!game) return;
  for (const [g, by] of game.locks) {
    if (by === playerId) {
      game.locks.delete(g);
      io.to(room.code).emit('piece:lock', { g, by: null });
    }
  }
}

function deleteRoomImage(room: Room) {
  if (room.image) {
    fs.rm(room.image.file, { force: true }, () => {});
    room.image = null;
  }
  if (room.settings.image?.kind === 'upload') room.settings.image = null;
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function galleryUrlIsValid(url: string): boolean {
  if (!url.startsWith('/gallery/')) return false;
  const rel = decodeURIComponent(url.slice('/gallery/'.length));
  const full = path.resolve(GALLERY_DIR, rel);
  return full.startsWith(GALLERY_DIR + path.sep) && fs.existsSync(full) && fs.statSync(full).isFile();
}

// ---------------------------------------------------------------- sockets
io.on('connection', (socket) => {
  socket.on('room:create', (raw: unknown, ack: Ack<{ code: string }>) => {
    if (typeof ack !== 'function') return;
    const profile = sanitizeProfile(raw);
    if (!profile) return ack({ ok: false, error: 'Profil invalide : choisis un pseudo.' });
    const room = createRoom();
    ack({ ok: true, code: room.code });
  });

  socket.on('room:join', (raw: { code?: unknown; profile?: unknown }, ack: Ack) => {
    if (typeof ack !== 'function') return;
    const code = typeof raw?.code === 'string' ? raw.code.toUpperCase().trim() : '';
    const profile = sanitizeProfile(raw?.profile);
    if (!profile) return ack({ ok: false, error: 'Profil invalide : choisis un pseudo.' });
    const room = rooms.get(code);
    if (!room) return ack({ ok: false, error: 'Salle introuvable. Vérifie le code ou crée une nouvelle partie.' });

    // Quitte une éventuelle salle précédente sur ce socket
    const prev = playerOf(socket);
    if (prev && prev.room !== room) {
      prev.player.sockets.delete(socket.id);
      socket.leave(prev.room.code);
      broadcastState(prev.room);
    }

    let player = room.players.find((p) => p.secret === profile.playerId);
    if (!player) {
      if (room.players.length >= 2) return ack({ ok: false, error: 'Cette salle est déjà complète (2 joueurs maximum).' });
      player = { secret: profile.playerId, id: publicId(), name: profile.name, avatar: profile.avatar, color: profile.color, sockets: new Set(), lastChat: 0 };
      room.players.push(player);
      if (!room.hostId) room.hostId = player.id;
    } else {
      player.name = profile.name;
      player.avatar = profile.avatar;
      player.color = profile.color;
    }
    player.sockets.add(socket.id);
    socket.data = { code: room.code, secret: player.secret };
    socket.join(room.code);
    touch(room);
    broadcastState(room); // l'état arrive avant l'accusé de réception (resynchronisation côté client)
    ack({ ok: true });
  });

  socket.on('settings:update', (raw: Partial<Settings>) => {
    const ctx = playerOf(socket);
    if (!ctx || !raw || typeof raw !== 'object') return;
    const { room, player } = ctx;
    if (player.id !== room.hostId || room.phase !== 'lobby') return;
    const s = room.settings;
    if (raw.mode === 'coop' || raw.mode === 'race') s.mode = raw.mode;
    if (DIFFICULTIES.includes(raw.pieces as never)) s.pieces = raw.pieces!;
    if (typeof raw.rotation === 'boolean') s.rotation = raw.rotation;
    if (typeof raw.preview === 'boolean') s.preview = raw.preview;
    if (raw.image && raw.image.kind === 'gallery' && typeof raw.image.url === 'string' && galleryUrlIsValid(raw.image.url)) {
      deleteRoomImage(room);
      s.image = { kind: 'gallery', url: raw.image.url };
    }
    touch(room);
    broadcastState(room);
  });

  socket.on('game:start', (_: unknown, ack?: Ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const ctx = playerOf(socket);
    if (!ctx) return reply({ ok: false, error: 'Salle introuvable.' });
    const { room, player } = ctx;
    if (room.phase === 'lobby' && player.id !== room.hostId) return reply({ ok: false, error: "Seul le créateur de la salle peut lancer la partie." });
    if (room.phase === 'playing') return reply({ ok: false, error: 'La partie est déjà en cours.' });
    const connected = room.players.filter((p) => p.sockets.size > 0).length;
    if (room.settings.mode === 'race' && connected < 2) return reply({ ok: false, error: 'Le mode Course se joue à deux : attends ton adversaire.' });
    try {
      startGame(room);
    } catch (e) {
      return reply({ ok: false, error: (e as Error).message });
    }
    touch(room);
    reply({ ok: true });
    broadcastState(room);
  });

  socket.on('game:lobby', () => {
    const ctx = playerOf(socket);
    if (!ctx) return;
    const { room } = ctx;
    if (room.phase === 'playing' && ctx.player.id !== room.hostId) return;
    room.phase = 'lobby';
    room.game = null;
    touch(room);
    broadcastState(room);
  });

  socket.on('piece:grab', (raw: { g?: unknown }, ack: Ack) => {
    if (typeof ack !== 'function') return;
    const ctx = playerOf(socket);
    const game = ctx?.room.game;
    if (!ctx || !game || ctx.room.phase !== 'playing' || !Number.isInteger(raw?.g)) return ack({ ok: false, error: 'invalide' });
    if (game.mode === 'race') return ack({ ok: true });
    const g = raw.g as number;
    const holder = game.locks.get(g);
    if (holder && holder !== ctx.player.id) return ack({ ok: false, error: 'verrouillée' });
    releaseLocksOf(ctx.room, ctx.player.id);
    game.locks.set(g, ctx.player.id);
    socket.to(ctx.room.code).emit('piece:lock', { g, by: ctx.player.id });
    ack({ ok: true });
  });

  socket.on('piece:move', (raw: { g?: unknown; id?: unknown; x?: unknown; y?: unknown }) => {
    const ctx = playerOf(socket);
    const game = ctx?.room.game;
    if (!ctx || !game || game.mode !== 'coop' || ctx.room.phase !== 'playing') return;
    if (!Number.isInteger(raw?.g) || !Number.isInteger(raw?.id) || !isFiniteNum(raw?.x) || !isFiniteNum(raw?.y)) return;
    if (game.locks.get(raw.g as number) !== ctx.player.id) return;
    socket.to(ctx.room.code).volatile.emit('piece:move', { g: raw.g, id: raw.id, x: raw.x, y: raw.y, by: ctx.player.id });
  });

  socket.on('piece:patch', (raw: { pieces?: unknown; moved?: unknown; release?: unknown }) => {
    const ctx = playerOf(socket);
    const game = ctx?.room.game;
    if (!ctx || !game || ctx.room.phase !== 'playing' || !Array.isArray(raw?.pieces)) return;
    const { room, player } = ctx;
    const board = getBoard(game, player.id);
    const total = board.length;
    const applied: PieceTuple[] = [];
    for (const t of raw.pieces.slice(0, total)) {
      if (!Array.isArray(t) || t.length !== 6) continue;
      const [id, x, y, r, g, p] = t;
      if (!Number.isInteger(id) || id < 0 || id >= total) continue;
      if (!isFiniteNum(x) || !isFiniteNum(y) || ![0, 90, 180, 270].includes(r)) continue;
      if (!Number.isInteger(g) || g < 0 || g >= total || (p !== 0 && p !== 1)) continue;
      board[id] = {
        x: Math.min(WORLD.maxX + 200, Math.max(WORLD.minX - 200, x)),
        y: Math.min(WORLD.maxY + 200, Math.max(WORLD.minY - 200, y)),
        r,
        g,
        p: p === 1,
      };
      applied.push(pieceToTupleSafe(id, board[id]));
    }
    if (raw.moved === true) game.moves[player.id] = (game.moves[player.id] ?? 0) + 1;
    if (Number.isInteger(raw.release) && game.locks.get(raw.release as number) === player.id) {
      game.locks.delete(raw.release as number);
      socket.to(room.code).emit('piece:lock', { g: raw.release, by: null });
    }
    if (game.mode === 'coop' && applied.length) socket.to(room.code).emit('piece:patch', { pieces: applied, by: player.id });
    touch(room);
    io.to(room.code).emit('progress', { progress: progressOf(game), moves: game.moves });

    if (board.every((p) => p.p)) {
      room.phase = 'finished';
      game.finishedAt = Date.now();
      game.winnerId = game.mode === 'race' ? player.id : null;
      game.locks.clear();
      broadcastState(room);
    }

  });

  socket.on('chat:send', (raw: { kind?: unknown; index?: unknown }, ack?: Ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    const ctx = playerOf(socket);
    if (!ctx) return reply({ ok: false, error: 'Salle introuvable.' });
    const kind = raw?.kind;
    const index = raw?.index;
    const list = kind === 'emoji' ? REACTIONS : kind === 'phrase' ? PHRASES : null;
    if (!list || !Number.isInteger(index) || (index as number) < 0 || (index as number) >= list.length) return reply({ ok: false, error: 'Message inconnu.' });
    const now = Date.now();
    if (now - ctx.player.lastChat < CHAT_COOLDOWN_MS) return reply({ ok: false, error: 'Doucement ! 1 message par seconde.' });
    ctx.player.lastChat = now;
    const msg: ChatMessage = { id: crypto.randomBytes(6).toString('hex'), from: ctx.player.id, kind: kind as ChatMessage['kind'], index: index as number, at: now };
    io.to(ctx.room.code).emit('chat:msg', msg);
    touch(ctx.room);
    reply({ ok: true });
  });

  socket.on('disconnect', () => {
    const ctx = playerOf(socket);
    if (!ctx) return;
    ctx.player.sockets.delete(socket.id);
    if (ctx.player.sockets.size === 0) releaseLocksOf(ctx.room, ctx.player.id);
    touch(ctx.room);
    broadcastState(ctx.room);
  });
});

function pieceToTupleSafe(id: number, s: { x: number; y: number; r: number; g: number; p: boolean }): PieceTuple {
  return [id, s.x, s.y, s.r, s.g, s.p ? 1 : 0];
}

// ---------------------------------------------------------------- HTTP : images
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } });

function detectImageType(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}

const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

function hostRoom(req: Request, res: Response): Room | null {
  const room = rooms.get(String(req.params.code ?? '').toUpperCase());
  const secret = req.header('x-player-id');
  const player = room?.players.find((p) => p.secret === secret);
  if (!room || !player) {
    res.status(404).json({ error: 'Salle introuvable.' });
    return null;
  }
  if (player.id !== room.hostId) {
    res.status(403).json({ error: "Seul le créateur de la salle peut changer l'image." });
    return null;
  }
  return room;
}

app.post('/api/rooms/:code/image', upload.single('image'), (req, res) => {
  const room = hostRoom(req, res);
  if (!room) return;
  if (room.phase !== 'lobby') return void res.status(409).json({ error: 'Impossible de changer d’image pendant une partie.' });
  const file = req.file;
  if (!file) return void res.status(400).json({ error: 'Aucun fichier reçu.' });
  const type = detectImageType(file.buffer);
  if (!type || !['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
    return void res.status(415).json({ error: 'Format refusé : seuls JPG, PNG et WEBP sont acceptés.' });
  }
  deleteRoomImage(room);
  const token = crypto.randomBytes(24).toString('hex');
  const filePath = path.join(UPLOAD_DIR, `${token}.${type}`);
  fs.writeFileSync(filePath, file.buffer);
  const createdAt = Date.now();
  room.image = { token, file: filePath, createdAt };
  room.settings.image = { kind: 'upload', url: `/api/images/${token}?room=${room.code}`, expiresAt: createdAt + IMAGE_TTL_MS };
  touch(room);
  broadcastState(room);
  res.json({ ok: true });
});

app.delete('/api/rooms/:code/image', (req, res) => {
  const room = hostRoom(req, res);
  if (!room) return;
  deleteRoomImage(room);
  touch(room);
  broadcastState(room);
  res.json({ ok: true });
});

app.get('/api/images/:token', (req, res) => {
  const token = String(req.params.token);
  const room = rooms.get(String(req.query.room ?? '').toUpperCase());
  if (!/^[a-f0-9]{48}$/.test(token) || !room?.image || room.image.token !== token) {
    return void res.status(404).json({ error: 'Image introuvable ou expirée.' });
  }
  const ext = path.extname(room.image.file).slice(1);
  res.setHeader('Content-Type', MIME[ext] ?? 'application/octet-stream');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  fs.createReadStream(room.image.file).pipe(res);
});

// ---------------------------------------------------------------- HTTP : galerie
const GALLERY_EXT = /\.(jpe?g|png|webp|svg)$/i;
app.get('/api/gallery', (_req, res) => {
  const items: { category: string; name: string; url: string }[] = [];
  for (const cat of fs.readdirSync(GALLERY_DIR, { withFileTypes: true })) {
    if (!cat.isDirectory()) continue;
    for (const f of fs.readdirSync(path.join(GALLERY_DIR, cat.name))) {
      if (!GALLERY_EXT.test(f)) continue;
      items.push({
        category: cat.name,
        name: f.replace(GALLERY_EXT, '').replace(/[-_]/g, ' '),
        url: `/gallery/${encodeURIComponent(cat.name)}/${encodeURIComponent(f)}`,
      });
    }
  }
  res.json(items);
});
app.use('/gallery', express.static(GALLERY_DIR, { maxAge: '7d' }));

app.get('/api/health', (_req, res) => void res.json({ ok: true, rooms: rooms.size }));

// ---------------------------------------------------------------- client compilé (déploiement en un seul service)
if (fs.existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api\/|\/socket\.io\/).*/, (_req, res) => res.sendFile(path.join(CLIENT_DIST, 'index.html')));
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Image trop lourde : 10 Mo maximum.' : 'Envoi refusé.';
    return void res.status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: msg });
  }
  console.error(err);
  res.status(500).json({ error: 'Erreur serveur.' });
});

// ---------------------------------------------------------------- nettoyage automatique
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.image && now - room.image.createdAt > IMAGE_TTL_MS) {
      deleteRoomImage(room);
      broadcastState(room);
    }
    const anyoneHere = room.players.some((p) => p.sockets.size > 0);
    if (!anyoneHere && now - room.lastActive > ROOM_TTL_MS) {
      deleteRoomImage(room);
      rooms.delete(room.code);
    }
  }
}, 10 * 60 * 1000).unref();

server.listen(PORT, () => {
  console.log(`🧩 Serveur Med & Kaoutar prêt sur http://localhost:${PORT}`);
});
