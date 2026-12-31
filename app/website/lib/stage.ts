// One fixed 3D canvas for the whole page. Every coin is a real customer from the final test window.
// Scroll only moves four numbers (hero, map, away, finale). Their sum says which formation the coins are in,
// so scrolling back replays everything exactly.
import * as THREE from "three";
import { INK, LIGHT, PALE } from "./data";
import type { Key, Win } from "./policy";

const VIEW = 10;                                   // the visible height, in world units, at z = 0
const [CLOUD, WALL, LEFT, PICK, POUND, MAP, AWAY] = [0, 1, 2, 3, 4, 5, 6];
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/** Height on the map, 0 to 1. Money is squeezed (log) because a few customers spend 100 times more than the rest. */
export const moneyY = (spend: number) => (spend <= 0 ? 0 : 0.07 + 0.93 * clamp(Math.log10(spend / 5) / Math.log10(70000 / 5)));

type Pose = { x: number; y: number; z: number; rx: number; ry: number; s: number; c: THREE.Color };
type Box = { x: number; y: number; w: number; h: number };

export class Stage {
  hero = 0; map = 0; away = 0; finale = 0;         // written by GSAP
  picks = new Set<number>(); paid = new Set<number>(); heroPicks: Set<number>; policy: Key = "C"; reveal = false;
  mapXY: Float32Array;                             // where each coin is on the map, in 0..1, for hover
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(20, 1, 1, 60);
  private coins: THREE.InstancedMesh;
  private sun = new THREE.DirectionalLight(0xffffff, 2.7);
  private floor: THREE.Mesh;
  private glyph: [number, number][] = [];
  private pickOrder = new Map<number, number>();
  private cur: Float32Array;                       // smoothed colour and size, so policy switches glide
  private mouse = { x: 99, y: 99, tx: 99, ty: 99, on: 0 };
  private raf = 0; private last = 0; private time = 0; private W = 16;
  private calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private off = new AbortController();

  constructor(private canvas: HTMLCanvasElement, private win: Win, heroPicks: number[]) {
    const n = win.id.length, phone = innerWidth < 760;
    this.heroPicks = new Set(heroPicks);
    heroPicks.forEach((i, k) => this.pickOrder.set(i, k));
    this.picks = this.heroPicks;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.75 : 2));
    this.renderer.shadowMap.enabled = !phone;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera.position.z = VIEW / 2 / Math.tan((10 * Math.PI) / 180);

    // a coin with a raised rim: the profile is spun around its axis
    const prof = [[0, 0.075], [0.36, 0.075], [0.39, 0.12], [0.47, 0.12], [0.5, 0.09], [0.5, -0.09], [0.47, -0.12], [0.39, -0.12], [0.36, -0.075], [0, -0.075]];
    const geo = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), phone ? 16 : 26).toNonIndexed();
    geo.computeVertexNormals();
    geo.rotateX(Math.PI / 2);                      // face the camera
    this.coins = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.04, side: THREE.DoubleSide }), n);
    this.coins.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    this.coins.frustumCulled = false;
    this.coins.castShadow = this.coins.receiveShadow = !phone;
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 30), new THREE.ShadowMaterial({ opacity: 0.16 }));
    this.floor.receiveShadow = true;
    this.sun.position.set(-6, 8, 17);
    this.sun.castShadow = !phone;
    if (phone) this.sun.intensity = 2.1;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.radius = 3;
    this.scene.add(this.coins, this.floor, this.sun, new THREE.HemisphereLight(0xffffff, 0x9aa09c, 1.9));

    this.cur = new Float32Array(n * 4);
    this.mapXY = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      this.mapXY[i * 2] = win.p[i];
      this.mapXY[i * 2 + 1] = win.spend90[i] > 0 ? moneyY(win.spend90[i]) : hash(i + 9) * 0.035;
    }
    this.glyph = poundSign(heroPicks.length);
    this.resize();
    const signal = this.off.signal;
    addEventListener("resize", () => this.resize(), { signal });
    addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return;
      this.mouse.tx = (e.clientX / innerWidth - 0.5) * this.W; this.mouse.ty = (0.5 - e.clientY / innerHeight) * VIEW;
      if (!this.mouse.on) { this.mouse.x = this.mouse.tx; this.mouse.y = this.mouse.ty; this.mouse.on = 1; }
    }, { signal, passive: true });
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() { cancelAnimationFrame(this.raf); this.off.abort(); this.coins.geometry.dispose(); this.renderer.dispose(); }

  private resize() {
    this.W = (VIEW * innerWidth) / innerHeight;
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight, false);
    const s = this.sun.shadow.camera;
    s.left = -this.W * 0.7; s.right = this.W * 0.7; s.top = 8; s.bottom = -8; s.far = 45;
    s.updateProjectionMatrix();
  }

  /** The page decides where things go: read an element's place on screen and turn it into world units. */
  private box(name: string): Box {
    const r = document.querySelector(`[data-stage="${name}"]`)?.getBoundingClientRect();
    if (!r) return { x: 0, y: 0, w: this.W, h: VIEW };
    const k = VIEW / innerHeight;
    return { x: r.left * k - this.W / 2, y: VIEW / 2 - r.bottom * k, w: r.width * k, h: r.height * k };
  }

  private pose(form: number, i: number, o: Pose, b: Record<string, Box>, grid: { cols: number; rows: number; cell: number }) {
    const w = this.win, n = w.id.length, h1 = hash(i), h2 = hash(i + 0.37), h3 = hash(i + 0.71), t = this.time;
    const picked = this.heroPicks.has(i), W = this.W;
    o.z = 0; o.rx = 0; o.ry = 0;
    if (form === CLOUD || form > AWAY) {
      // a slow river of loose coins that bends across the screen
      const end = form > AWAY, u = (h1 + t * 0.006) % 1, a = h2 * 6.283 + t * 0.12, r = (0.25 + 0.75 * Math.sqrt(h3)) * (end ? 3.4 : 2.5);
      o.x = (u - 0.5) * W * 1.35;
      o.y = (end ? -2.6 : -0.7) + Math.sin(u * 5.2 + 0.6) * (end ? 0.6 : 2.3) + Math.sin(a) * r * (end ? 0.55 : 0.8);
      o.z = Math.cos(a) * r * 0.8;
      o.rx = h2 * 6.28 + t * (0.2 + h3 * 0.5); o.ry = h3 * 6.28 + t * (0.15 + h1 * 0.4);
      const fade = clamp(Math.min(u, 1 - u) * 14);
      o.s = (0.2 + h3 * 0.24) * fade; o.c = end ? (h2 < 0.72 ? PALE_C : INK_C) : picked ? COL.C : PALE_C;
    } else if (form <= PICK) {
      const col = i % grid.cols, row = Math.floor(i / grid.cols), box = b.wall;
      o.x = box.x + (col + 0.5) * (box.w / grid.cols); o.y = box.y + box.h - (row + 0.5) * (box.h / grid.rows);
      o.s = grid.cell * 0.93; o.c = PALE_C;
      o.ry = Math.sin(t * 0.9 - col * 0.09 + row * 0.12) * 0.42;   // light runs across the wall like wind
      if (form === LEFT && w.left[i]) { o.y -= VIEW * 1.25; o.z = 1.5 + h1 * 2; o.rx = 5 + h2 * 8; o.ry = h3 * 9; o.c = INK_C; }
      if (form === PICK) { if (picked) { o.z = 1.1; o.s *= 1.25; o.c = COL.C; } else o.s *= 0.42; }
    } else if (form === POUND) {
      const k = this.pickOrder.get(i);
      if (k === undefined) { o.x = (h1 - 0.5) * W * 1.2; o.y = -VIEW * (0.75 + h2 * 0.5); o.rx = h2 * 9; o.ry = h3 * 9; o.s = 0.12; o.c = PALE_C; }
      else {
        const g = this.glyph[k], box = b.pound, size = Math.min(box.w, box.h);
        o.x = box.x + box.w / 2 + (g[0] - 0.5) * size; o.y = box.y + box.h / 2 + (0.5 - g[1]) * size;
        o.ry = Math.sin(t * 0.7 + g[0] * 3) * 0.55; o.rx = Math.cos(t * 0.6 + g[1] * 3) * 0.3;
        o.s = size * 0.062; o.c = COL.C;
      }
    } else if (form === MAP) {
      const box = b.map, on = this.picks.has(i), paid = this.paid.has(i);
      o.x = box.x + this.mapXY[i * 2] * box.w; o.y = box.y + this.mapXY[i * 2 + 1] * box.h;
      const base = Math.min(0.15, 0.09 + this.W * 0.003);
      o.s = base; o.c = PALE_C;
      if (on) { o.z = 0.7; o.s = base * 1.55; o.c = COL[this.policy]; }
      if (on && this.reveal && !paid) { o.z = 0.15; o.s = base * 1.1; o.c = INK_C; }
      if (on && this.reveal && paid) o.s = base * 2;
    } else {
      o.x = (h1 - 0.5) * W * 2.2; o.y = VIEW * (0.7 + h2 * 0.7); o.z = h3 * 3; o.rx = h2 * 9; o.ry = h3 * 9; o.s = 0; o.c = PALE_C;
    }
    void n;
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    const f = this.hero + this.map + this.away + this.finale;
    const hidden = f > AWAY - 0.001 && f < AWAY + 0.001;
    this.canvas.style.opacity = String(0.6 + 0.4 * clamp(f * 1.6));    // softer behind the headline, full strength once coins matter
    this.canvas.style.visibility = hidden ? "hidden" : "visible";
    if (hidden || document.hidden) return;
    if (!this.calm) this.time += dt;

    const m = this.mouse, follow = 1 - Math.exp(-dt * 9);
    m.x += (m.tx - m.x) * follow; m.y += (m.ty - m.y) * follow;
    const from = Math.min(Math.floor(f), AWAY + 1), u = f - from, n = this.win.id.length;
    const b = { wall: this.box("wall"), pound: this.box("pound"), map: this.box("map") };
    const cell = Math.sqrt((b.wall.w * b.wall.h) / n), cols = Math.ceil(b.wall.w / cell), rows = Math.ceil(n / cols);
    const grid = { cols, rows, cell: Math.min(b.wall.w / cols, b.wall.h / rows) };
    const glide = 1 - Math.exp(-dt * 7), spread = 0.55;
    // coins get out of the pointer's way, except on the map where you need to read them
    const push = m.on * (f < 5 ? clamp(5 - f) : f > AWAY ? 1 : 0) * (this.calm ? 0 : 1);

    for (let i = 0; i < n; i++) {
      const h = hash(i + 0.13);
      // neighbours leave a moment apart: left to right on the wall, at random elsewhere
      const delay = from === WALL || from === LEFT ? ((i % cols) / cols) * 0.7 + h * 0.3 : h;
      const v = ease(clamp(u * (1 + spread) - delay * spread));
      this.pose(from, i, A, b, grid);
      let { x, y, z, rx, ry, s } = A, c = A.c, r = A.c.r, g = A.c.g, bl = A.c.b;
      if (v > 0) {
        this.pose(from + 1, i, B, b, grid);
        const arc = Math.sin(v * Math.PI);
        x += (B.x - x) * v; y += (B.y - y) * v; z += (B.z - z) * v + arc * (0.6 + h * 1.4); s += (B.s - s) * v;
        rx += (B.rx - rx) * v; ry += (B.ry - ry) * v + arc * (h > 0.5 ? 2.4 : -2.4);
        const q = clamp(v * 1.8); c = B.c; r += (c.r - r) * q; g += (c.g - g) * q; bl += (c.b - bl) * q;
      }
      if (push) {
        const dx = x - m.x, dy = y - m.y, d2 = dx * dx + dy * dy;
        if (d2 < 9) { const e = Math.exp(-d2 / 1.1) * push, d = Math.sqrt(d2) + 0.001; x += (dx / d) * e * 0.75; y += (dy / d) * e * 0.75; z += e * 1.1; rx += e * dy * 1.6; ry += e * dx * 1.6; }
      }
      // size and colour ease towards their target, so changing the policy ripples instead of snapping
      const k = i * 4, still = from === MAP || (from === POUND && u > 0.98) ? glide * (0.4 + h * 0.9) : 1;
      this.cur[k] += (s - this.cur[k]) * still; this.cur[k + 1] += (r - this.cur[k + 1]) * still;
      this.cur[k + 2] += (g - this.cur[k + 2]) * still; this.cur[k + 3] += (bl - this.cur[k + 3]) * still;
      E.set(rx, ry, 0); Q.setFromEuler(E); P.set(x, y, z); S.setScalar(Math.max(0.0001, this.cur[k]));
      M.compose(P, Q, S); this.coins.setMatrixAt(i, M);
      this.coins.instanceColor!.setXYZ(i, this.cur[k + 1], this.cur[k + 2], this.cur[k + 3]);
    }
    this.coins.instanceMatrix.needsUpdate = true; this.coins.instanceColor!.needsUpdate = true;
    this.floor.position.z = -0.35 - 3.5 * (f < 1 ? 1 - ease(clamp(f)) : f > 5 ? clamp((f - 5) * 2) : 0);
    this.renderer.render(this.scene, this.camera);
  };
}

const PALE_C = new THREE.Color(PALE), INK_C = new THREE.Color(INK);
const COL = { A: new THREE.Color(LIGHT.A), B: new THREE.Color(LIGHT.B), C: new THREE.Color(LIGHT.C) };
const pose = (): Pose => ({ x: 0, y: 0, z: 0, rx: 0, ry: 0, s: 0, c: PALE_C });
const A = pose(), B = pose(), E = new THREE.Euler(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), M = new THREE.Matrix4();

/** Draw a big £, then spread n points evenly over it (each new point goes where there is most room). */
function poundSign(n: number): [number, number][] {
  const size = 160, c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.font = "900 200px Arial, sans-serif"; g.textAlign = "center"; g.fillText("£", size / 2, size * 0.95);
  const px = g.getImageData(0, 0, size, size).data, spots: [number, number][] = [];
  for (let y = 0; y < size; y += 2) for (let x = 0; x < size; x += 2) if (px[(y * size + x) * 4 + 3] > 128) spots.push([x / size, y / size]);
  const room = new Float32Array(spots.length).fill(9), out: [number, number][] = [];
  let next = 0;
  for (let k = 0; k < n; k++) {
    const p = spots[next]; out.push(p);
    let best = -1;
    for (let j = 0; j < spots.length; j++) {
      room[j] = Math.min(room[j], (spots[j][0] - p[0]) ** 2 + (spots[j][1] - p[1]) ** 2);
      if (room[j] > best) { best = room[j]; next = j; }
    }
  }
  return out;
}
