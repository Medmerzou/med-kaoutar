// Moteur du puzzle : rendu des pièces (canvas découpés), glisser-déposer tactile/souris,
// aimantation au plateau et entre pièces voisines, zoom et déplacement de la vue.
import { BOARD_SIZE, TRAY, WORLD, pieceToTuple, type PieceState, type PieceTuple } from '../../../shared/protocol';

interface Edges {
  t: number;
  r: number;
  b: number;
  l: number;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Formes des bords (tenon +1 / mortaise -1 / plat 0), déterministes à partir de la graine. */
export function makeEdges(n: number, seed: number): Edges[] {
  const rnd = mulberry32(seed);
  const h: number[][] = []; // bord vertical entre (r,c) et (r,c+1)
  const v: number[][] = []; // bord horizontal entre (r,c) et (r+1,c)
  for (let r = 0; r < n; r++) {
    h.push([]);
    v.push([]);
    for (let c = 0; c < n; c++) {
      h[r].push(rnd() < 0.5 ? 1 : -1);
      v[r].push(rnd() < 0.5 ? 1 : -1);
    }
  }
  const out: Edges[] = [];
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      out.push({
        t: r === 0 ? 0 : -v[r - 1][c],
        r: c === n - 1 ? 0 : h[r][c],
        b: r === n - 1 ? 0 : v[r][c],
        l: c === 0 ? 0 : -h[r][c - 1],
      });
  return out;
}

function edgeTo(path: Path2D, x0: number, y0: number, x1: number, y1: number, sign: number) {
  if (!sign) {
    path.lineTo(x1, y1);
    return;
  }
  const dx = x1 - x0;
  const dy = y1 - y0;
  // normale sortante (le contour est parcouru dans le sens horaire)
  const nx = dy * sign;
  const ny = -dx * sign;
  const P = (t: number, h: number): [number, number] => [x0 + dx * t + nx * h, y0 + dy * t + ny * h];
  path.lineTo(...P(0.37, 0));
  path.bezierCurveTo(...P(0.42, 0), ...P(0.44, 0.06), ...P(0.4, 0.12));
  path.bezierCurveTo(...P(0.35, 0.2), ...P(0.42, 0.26), ...P(0.5, 0.26));
  path.bezierCurveTo(...P(0.58, 0.26), ...P(0.65, 0.2), ...P(0.6, 0.12));
  path.bezierCurveTo(...P(0.56, 0.06), ...P(0.58, 0), ...P(0.63, 0));
  path.lineTo(x1, y1);
}

function piecePath(S: number, P: number, e: Edges): Path2D {
  const p = new Path2D();
  p.moveTo(P, P);
  edgeTo(p, P, P, P + S, P, e.t);
  edgeTo(p, P + S, P, P + S, P + S, e.r);
  edgeTo(p, P + S, P + S, P, P + S, e.b);
  edgeTo(p, P, P + S, P, P, e.l);
  p.closePath();
  return p;
}

export interface DropInfo {
  release: number;
  moved: boolean;
  snapped: boolean;
  placed: boolean;
}

export interface EngineOptions {
  container: HTMLElement;
  n: number;
  seed: number;
  rotation: boolean;
  image: HTMLCanvasElement;
  board: PieceState[];
  myColor: string;
  locks: Map<number, string>; // groupe -> couleur de l'autre joueur
  onGrab: (g: number) => Promise<boolean>;
  onMove: (g: number, id: number, x: number, y: number) => void;
  onDrop: (pieces: PieceTuple[], info: DropInfo) => void;
}

interface DragState {
  g: number;
  members: number[];
  pointerId: number;
  start: { x: number; y: number };
  startScreen: { x: number; y: number };
  origins: { x: number; y: number }[];
  startT: number;
  moved: boolean;
  lastSent: number;
}

const DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export class PuzzleEngine {
  private o: EngineOptions;
  private world: HTMLDivElement;
  private pieces: PieceState[];
  private els: HTMLCanvasElement[] = [];
  private paths: Path2D[] = [];
  private order: number[] = [];
  private s: number;
  private pad: number;
  private scalePx: number; // pixels de canvas par unité monde
  private hit = document.createElement('canvas').getContext('2d')!;
  private view = { k: 1, tx: 0, ty: 0 };
  private fitK = 1;
  private userZoomed = false;
  private lockColors: Map<number, string>;
  private drag: DragState | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private pan: { pointerId: number; x: number; y: number } | null = null;
  private pinch: { dist: number; k: number; wx: number; wy: number } | null = null;
  private rect: DOMRect;
  private ro: ResizeObserver;
  private filters: string[] = [];

  constructor(o: EngineOptions) {
    this.o = o;
    this.pieces = o.board.map((p) => ({ ...p }));
    this.lockColors = new Map(o.locks);
    this.s = BOARD_SIZE / o.n;
    this.pad = this.s * 0.3;
    const cellPx = o.image.width / o.n;
    this.scalePx = cellPx / this.s;

    const c = o.container;
    c.style.touchAction = 'none';
    this.rect = c.getBoundingClientRect();
    this.world = document.createElement('div');
    this.world.className = 'mk-world';
    Object.assign(this.world.style, { position: 'absolute', left: '0', top: '0', transformOrigin: '0 0', willChange: 'transform' });
    c.appendChild(this.world);

    // Plateau et zone de pièces
    const board = document.createElement('div');
    board.className = 'mk-board';
    Object.assign(board.style, { position: 'absolute', left: '0px', top: '0px', width: `${BOARD_SIZE}px`, height: `${BOARD_SIZE}px`, zIndex: '0' });
    this.world.appendChild(board);
    const tray = document.createElement('div');
    tray.className = 'mk-tray';
    Object.assign(tray.style, {
      position: 'absolute',
      left: `${TRAY.x0}px`,
      top: `${TRAY.y0 - 20}px`,
      width: `${TRAY.x1 - TRAY.x0}px`,
      height: `${TRAY.y1 - TRAY.y0 + 40}px`,
      zIndex: '0',
    });
    this.world.appendChild(tray);

    this.buildPieces();
    this.resetOrder();
    this.fit();

    this.ro = new ResizeObserver(() => {
      this.rect = c.getBoundingClientRect();
      if (!this.userZoomed) this.fit();
      else this.applyView();
    });
    this.ro.observe(c);
    c.addEventListener('pointerdown', this.onDown);
    c.addEventListener('pointermove', this.onMoveEvt);
    c.addEventListener('pointerup', this.onUp);
    c.addEventListener('pointercancel', this.onUp);
    c.addEventListener('wheel', this.onWheel, { passive: false });
  }

  destroy() {
    const c = this.o.container;
    this.ro.disconnect();
    c.removeEventListener('pointerdown', this.onDown);
    c.removeEventListener('pointermove', this.onMoveEvt);
    c.removeEventListener('pointerup', this.onUp);
    c.removeEventListener('pointercancel', this.onUp);
    c.removeEventListener('wheel', this.onWheel);
    this.world.remove();
  }

  // ------------------------------------------------------------ rendu
  private buildPieces() {
    const { n, image } = this.o;
    const edges = makeEdges(n, this.o.seed);
    const S = image.width / n;
    const P = Math.ceil(S * 0.3);
    const size = S + 2 * P;
    const cssSize = this.s + 2 * this.pad;
    const shadow = Math.max(2, S * 0.03);
    for (let id = 0; id < n * n; id++) {
      const row = Math.floor(id / n);
      const col = id % n;
      const path = piecePath(S, P, edges[id]);
      const cv = document.createElement('canvas');
      cv.width = cv.height = Math.ceil(size);
      const g = cv.getContext('2d')!;
      g.save();
      g.shadowColor = 'rgba(0,0,0,0.35)';
      g.shadowBlur = shadow;
      g.shadowOffsetY = shadow * 0.4;
      g.fillStyle = '#888';
      g.fill(path);
      g.restore();
      g.save();
      g.clip(path);
      g.drawImage(image, P - col * S, P - row * S);
      g.restore();
      g.lineWidth = Math.max(1, S * 0.012);
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.stroke(path);
      g.lineWidth = Math.max(0.5, S * 0.006);
      g.strokeStyle = 'rgba(0,0,0,0.35)';
      g.stroke(path);
      Object.assign(cv.style, {
        position: 'absolute',
        left: '0',
        top: '0',
        width: `${cssSize}px`,
        height: `${cssSize}px`,
        transformOrigin: '50% 50%',
        pointerEvents: 'none',
      });
      this.world.appendChild(cv);
      this.els.push(cv);
      this.paths.push(path);
      this.filters.push('');
      this.render(id);
    }
    // Les chemins sont en pixels de canvas avec une marge P ; on convertit la marge monde en conséquence.
    this.pad = P / this.scalePx;
    for (const el of this.els) el.style.width = el.style.height = `${(S + 2 * P) / this.scalePx}px`;
    for (let id = 0; id < n * n; id++) this.render(id);
  }

  private render(id: number) {
    const p = this.pieces[id];
    this.els[id].style.transform = `translate(${p.x - this.pad}px, ${p.y - this.pad}px) rotate(${p.r}deg)`;
  }

  private resetOrder() {
    const ids = this.pieces.map((_, i) => i);
    const prev = new Map(this.order.map((id, i) => [id, i]));
    ids.sort((a, b) => {
      const pa = this.pieces[a].p ? 0 : 1;
      const pb = this.pieces[b].p ? 0 : 1;
      return pa - pb || (prev.get(a) ?? a) - (prev.get(b) ?? b);
    });
    this.order = ids;
    this.applyOrder();
  }

  private applyOrder() {
    this.order.forEach((id, i) => (this.els[id].style.zIndex = String(i + 1)));
  }

  private toTop(members: number[]) {
    const set = new Set(members);
    this.order = [...this.order.filter((i) => !set.has(i)), ...members];
    this.applyOrder();
  }

  private toBottom(members: number[]) {
    const set = new Set(members);
    this.order = [...members, ...this.order.filter((i) => !set.has(i))];
    this.applyOrder();
  }

  private refreshOutlines() {
    const dragSet = new Set(this.drag?.members ?? []);
    this.pieces.forEach((p, i) => {
      let f = '';
      if (dragSet.has(i)) f = `drop-shadow(0 0 4px ${this.o.myColor}) drop-shadow(0 0 4px ${this.o.myColor}) drop-shadow(0 10px 10px rgba(0,0,0,.3))`;
      else {
        const col = this.lockColors.get(p.g);
        if (col) f = `drop-shadow(0 0 4px ${col}) drop-shadow(0 0 4px ${col})`;
      }
      if (this.filters[i] !== f) {
        this.filters[i] = f;
        this.els[i].style.filter = f;
      }
    });
  }

  // ------------------------------------------------------------ vue (zoom / déplacement)
  fit() {
    const W = this.rect.width || 1;
    const H = this.rect.height || 1;
    const ww = WORLD.maxX - WORLD.minX;
    const wh = WORLD.maxY - WORLD.minY;
    const k = Math.min(W / ww, H / wh);
    this.fitK = k;
    this.view = { k, tx: (W - ww * k) / 2 - WORLD.minX * k, ty: (H - wh * k) / 2 - WORLD.minY * k };
    this.userZoomed = false;
    this.applyView();
  }

  /** Zoom centré sur le plateau (pratique sur téléphone). */
  focusBoard() {
    const W = this.rect.width;
    const H = this.rect.height;
    const k = Math.min(W / (BOARD_SIZE + 80), H / (BOARD_SIZE * 1.35));
    this.view = { k, tx: (W - BOARD_SIZE * k) / 2, ty: 12 };
    this.userZoomed = true;
    this.applyView();
  }

  zoomBy(f: number) {
    this.zoomAt(this.rect.width / 2, this.rect.height / 2, f);
  }

  private zoomAt(sx: number, sy: number, f: number) {
    const { k, tx, ty } = this.view;
    const nk = Math.min(this.fitK * 6, Math.max(this.fitK * 0.7, k * f));
    const wx = (sx - tx) / k;
    const wy = (sy - ty) / k;
    this.view = { k: nk, tx: sx - wx * nk, ty: sy - wy * nk };
    this.userZoomed = true;
    this.applyView();
  }

  private applyView() {
    const { k } = this.view;
    const W = this.rect.width;
    const H = this.rect.height;
    // garder au moins une partie du monde visible
    this.view.tx = Math.min(W * 0.7 - WORLD.minX * k, Math.max(W * 0.3 - WORLD.maxX * k, this.view.tx));
    this.view.ty = Math.min(H * 0.7 - WORLD.minY * k, Math.max(H * 0.3 - WORLD.maxY * k, this.view.ty));
    this.world.style.transform = `translate(${this.view.tx}px, ${this.view.ty}px) scale(${k})`;
  }

  private local(e: PointerEvent | WheelEvent) {
    return { x: e.clientX - this.rect.left, y: e.clientY - this.rect.top };
  }

  private toWorld(sx: number, sy: number) {
    return { x: (sx - this.view.tx) / this.view.k, y: (sy - this.view.ty) / this.view.k };
  }

  // ------------------------------------------------------------ sélection
  private hitTest(wx: number, wy: number): number | null {
    for (let i = this.order.length - 1; i >= 0; i--) {
      const id = this.order[i];
      const p = this.pieces[id];
      if (p.p) continue;
      let lx = wx - p.x;
      let ly = wy - p.y;
      if (lx < -this.pad || ly < -this.pad || lx > this.s + this.pad || ly > this.s + this.pad) {
        if (!p.r) continue;
      }
      if (p.r) {
        const cx = this.s / 2;
        const a = (-p.r * Math.PI) / 180;
        const dx = lx - cx;
        const dy = ly - cx;
        lx = cx + dx * Math.cos(a) - dy * Math.sin(a);
        ly = cx + dx * Math.sin(a) + dy * Math.cos(a);
      }
      const px = (lx + this.pad) * this.scalePx;
      const py = (ly + this.pad) * this.scalePx;
      if (this.hit.isPointInPath(this.paths[id], px, py)) return id;
    }
    return null;
  }

  private membersOf(g: number): number[] {
    const out: number[] = [];
    this.pieces.forEach((p, i) => p.g === g && out.push(i));
    return out;
  }

  // ------------------------------------------------------------ pointeurs
  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.rect = this.o.container.getBoundingClientRect();
    const pt = this.local(e);
    this.pointers.set(e.pointerId, pt);
    try {
      this.o.container.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (this.pointers.size === 2 && !this.drag) {
      const [a, b] = [...this.pointers.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const w = this.toWorld(mid.x, mid.y);
      this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, k: this.view.k, wx: w.x, wy: w.y };
      this.pan = null;
      return;
    }
    if (this.pointers.size > 1 || this.drag) return;
    const w = this.toWorld(pt.x, pt.y);
    const id = this.hitTest(w.x, w.y);
    if (id !== null && !this.lockColors.has(this.pieces[id].g)) {
      this.startDrag(id, e.pointerId, w, pt);
    } else {
      this.pan = { pointerId: e.pointerId, x: pt.x, y: pt.y };
    }
  };

  private startDrag(id: number, pointerId: number, w: { x: number; y: number }, pt: { x: number; y: number }) {
    const g = this.pieces[id].g;
    const members = this.membersOf(g);
    // l'ancre (premier membre) sert à synchroniser le déplacement du groupe
    members.sort((a, b) => (a === id ? -1 : b === id ? 1 : a - b));
    this.drag = {
      g,
      members,
      pointerId,
      start: w,
      startScreen: pt,
      origins: members.map((i) => ({ x: this.pieces[i].x, y: this.pieces[i].y })),
      startT: performance.now(),
      moved: false,
      lastSent: 0,
    };
    for (const i of members) this.els[i].style.transition = 'none';
    this.toTop(members);
    this.refreshOutlines();
    void this.o.onGrab(g).then((ok) => {
      if (ok || this.drag?.g !== g) return;
      // refusé : l'autre joueur tient déjà ce groupe
      const d = this.drag;
      d.members.forEach((i, k) => {
        this.pieces[i].x = d.origins[k].x;
        this.pieces[i].y = d.origins[k].y;
        this.render(i);
      });
      this.drag = null;
      this.refreshOutlines();
    });
  }

  private onMoveEvt = (e: PointerEvent) => {
    if (!this.pointers.has(e.pointerId)) return;
    const pt = this.local(e);
    this.pointers.set(e.pointerId, pt);
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const nk = Math.min(this.fitK * 6, Math.max(this.fitK * 0.7, (this.pinch.k * dist) / this.pinch.dist));
      this.view = { k: nk, tx: mid.x - this.pinch.wx * nk, ty: mid.y - this.pinch.wy * nk };
      this.userZoomed = true;
      this.applyView();
      return;
    }
    const d = this.drag;
    if (d && d.pointerId === e.pointerId) {
      const w = this.toWorld(pt.x, pt.y);
      const wx = Math.min(WORLD.maxX, Math.max(WORLD.minX, w.x));
      const wy = Math.min(WORLD.maxY, Math.max(WORLD.minY, w.y));
      const dx = wx - d.start.x;
      const dy = wy - d.start.y;
      if (!d.moved && Math.hypot(pt.x - d.startScreen.x, pt.y - d.startScreen.y) > 6) d.moved = true;
      if (!d.moved) return;
      d.members.forEach((i, k) => {
        this.pieces[i].x = d.origins[k].x + dx;
        this.pieces[i].y = d.origins[k].y + dy;
        this.render(i);
      });
      const now = performance.now();
      if (now - d.lastSent > 50) {
        d.lastSent = now;
        const a = this.pieces[d.members[0]];
        this.o.onMove(d.g, d.members[0], a.x, a.y);
      }
      return;
    }
    if (this.pan && this.pan.pointerId === e.pointerId) {
      this.view.tx += pt.x - this.pan.x;
      this.view.ty += pt.y - this.pan.y;
      this.pan.x = pt.x;
      this.pan.y = pt.y;
      this.userZoomed = true;
      this.applyView();
    }
  };

  private onUp = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.pinch && this.pointers.size < 2) {
      this.pinch = null;
      const rest = [...this.pointers.entries()][0];
      if (rest) this.pan = { pointerId: rest[0], x: rest[1].x, y: rest[1].y };
      return;
    }
    if (this.drag && this.drag.pointerId === e.pointerId) this.endDrag(e.type === 'pointercancel');
    if (this.pan && this.pan.pointerId === e.pointerId) this.pan = null;
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.rect = this.o.container.getBoundingClientRect();
    const pt = this.local(e);
    this.zoomAt(pt.x, pt.y, Math.exp(-e.deltaY * 0.0015));
  };

  // ------------------------------------------------------------ dépôt et aimantation
  private endDrag(cancelled: boolean) {
    const d = this.drag!;
    this.drag = null;
    const tap = !d.moved && !cancelled && performance.now() - d.startT < 350;
    const originals = d.members;
    let moved = d.moved;

    if (tap && this.o.rotation && originals.length === 1 && !this.pieces[originals[0]].p) {
      const p = this.pieces[originals[0]];
      p.r = (p.r + 90) % 360;
      this.els[originals[0]].style.transition = 'transform 140ms ease-out';
      this.render(originals[0]);
      moved = true;
    }

    if (!moved) {
      this.refreshOutlines();
      this.o.onDrop([], { release: d.g, moved: false, snapped: false, placed: false });
      return;
    }

    const thr = this.s * 0.28;
    let g = d.g;
    let snapped = false;
    let placed = false;
    for (let iter = 0; iter < 8; iter++) {
      const mem = this.membersOf(g);
      if (this.tryBoard(mem, thr)) {
        placed = true;
        break;
      }
      const t = this.findMerge(mem, g, thr);
      if (!t) break;
      for (const i of mem) {
        const p = this.pieces[i];
        p.x += t.ox;
        p.y += t.oy;
        p.g = t.g;
        p.p = t.p;
      }
      snapped = true;
      g = t.g;
      if (t.p) {
        placed = true;
        break;
      }
    }
    const final = this.membersOf(g);
    const changed = [...new Set([...originals, ...final])];
    for (const i of changed) {
      this.els[i].style.transition = 'transform 90ms ease-out';
      this.render(i);
    }
    if (placed) this.toBottom(final);
    else this.toTop(final);
    this.refreshOutlines();
    this.o.onDrop(
      changed.map((i) => pieceToTuple(i, this.pieces[i])),
      { release: d.g, moved: true, snapped: snapped || placed, placed },
    );
  }

  private tryBoard(mem: number[], thr: number): boolean {
    if (mem.some((i) => this.pieces[i].r !== 0)) return false;
    const a = mem[0];
    const tx = (a % this.o.n) * this.s;
    const ty = Math.floor(a / this.o.n) * this.s;
    const dx = tx - this.pieces[a].x;
    const dy = ty - this.pieces[a].y;
    if (Math.hypot(dx, dy) > thr) return false;
    for (const i of mem) {
      const p = this.pieces[i];
      p.x = (i % this.o.n) * this.s;
      p.y = Math.floor(i / this.o.n) * this.s;
      p.p = true;
    }
    return true;
  }

  private findMerge(mem: number[], g: number, thr: number): { ox: number; oy: number; g: number; p: boolean } | null {
    const n = this.o.n;
    for (const i of mem) {
      const pi = this.pieces[i];
      if (pi.r !== 0) continue;
      const c = i % n;
      const r = Math.floor(i / n);
      for (const [dc, dr] of DIRS) {
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= n || nr >= n) continue;
        const j = nr * n + nc;
        const pj = this.pieces[j];
        if (pj.g === g || pj.r !== 0 || this.lockColors.has(pj.g)) continue;
        const ex = pi.x + dc * this.s;
        const ey = pi.y + dr * this.s;
        if (Math.abs(pj.x - ex) < thr && Math.abs(pj.y - ey) < thr) {
          return { ox: pj.x - ex, oy: pj.y - ey, g: pj.g, p: pj.p };
        }
      }
    }
    return null;
  }

  // ------------------------------------------------------------ mises à jour distantes
  /** Pièces modifiées par l'autre joueur (dépôt). */
  applyTuples(tuples: PieceTuple[]) {
    const dragSet = new Set(this.drag?.members ?? []);
    const placed: number[] = [];
    const loose: number[] = [];
    for (const [id, x, y, r, g, p] of tuples) {
      if (dragSet.has(id) || !this.pieces[id]) continue;
      this.pieces[id] = { x, y, r, g, p: p === 1 };
      this.els[id].style.transition = 'transform 120ms ease-out';
      this.render(id);
      (p ? placed : loose).push(id);
    }
    if (placed.length) this.toBottom(placed);
    if (loose.length) this.toTop(loose);
    this.refreshOutlines();
  }

  /** Déplacement en direct d'un groupe tenu par l'autre joueur. */
  remoteMove(g: number, id: number, x: number, y: number) {
    const a = this.pieces[id];
    if (!a || a.g !== g) return;
    const dx = x - a.x;
    const dy = y - a.y;
    const mem = this.membersOf(g);
    if (this.drag && mem.some((i) => this.drag!.members.includes(i))) return;
    for (const i of mem) {
      this.pieces[i].x += dx;
      this.pieces[i].y += dy;
      this.els[i].style.transition = 'transform 60ms linear';
      this.render(i);
    }
    if (this.order[this.order.length - 1] !== mem[mem.length - 1]) this.toTop(mem);
  }

  setLock(g: number, color: string | null) {
    if (color) this.lockColors.set(g, color);
    else this.lockColors.delete(g);
    this.refreshOutlines();
  }

  /** Resynchronisation complète (reconnexion, état serveur). */
  sync(board: PieceState[], locks: Map<number, string>) {
    const dragSet = new Set(this.drag?.members ?? []);
    board.forEach((s, i) => {
      if (dragSet.has(i) || !this.pieces[i]) return;
      const cur = this.pieces[i];
      if (cur.x !== s.x || cur.y !== s.y || cur.r !== s.r || cur.g !== s.g || cur.p !== s.p) {
        this.pieces[i] = { ...s };
        this.render(i);
      }
    });
    this.lockColors = new Map(locks);
    this.resetOrder();
    this.refreshOutlines();
  }
}
