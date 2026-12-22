import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { inPoly, toLngLat, toLocal, type CamSpot, type Mahalle3D, type Pt } from '../lib/mahalle3d';
import { LEVELS } from '../lib/traffic';
import { buildingsGeometry, flatPolygons, parts, ribbons, rnd } from './geometry';
import { borderMaterial, facadeMaterial, leafMaterial, poolMaterial, roadMaterial, shared, skyMaterial, trafficMaterial } from './materials';
import { CYCLE, HALF, isGreen, Traffic } from './traffic';

export type ViewMode = 'drone' | 'yuru' | 'kamera' | 'duvar' | 'gercek';
export interface CityOptions { onPick?: (camId: string) => void }

const GREENS = ['#7fae62', '#5b8a4c', '#8aa77b', '#6fa287'];

/** Bir mahallenin üç boyutlu canlandırması */
export class City {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly main = new THREE.PerspectiveCamera(55, 1, 0.5, 14000);
  private cctv = new THREE.PerspectiveCamera(62, 1, 0.4, 4000);
  private rig = new THREE.Group();
  private orbit: OrbitControls;
  private sun = new THREE.DirectionalLight('#fff1da', 3);
  private hemi = new THREE.HemisphereLight('#cfe2f7', '#8c8577', 1.1);
  private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private world = new THREE.Group();
  private context = new THREE.Group();
  private traffic: Traffic;
  private flow?: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private flowOwner: number[] = [];
  private lamps?: THREE.InstancedMesh;
  private signalHeads?: THREE.InstancedMesh;
  private signalPhase: number[] = [];
  private poles = new Map<string, THREE.Group>();
  private plain!: THREE.Mesh;
  private treeMesh?: THREE.InstancedMesh;
  private treeAt: { x: number; y: number; r: number; s: number }[] = [];
  private flowOn = true;
  private wall?: THREE.Mesh;
  private edgeLine?: THREE.Mesh;
  private borderOn = true;
  private people?: THREE.InstancedMesh;
  private walkers: { road: number; s: number; dir: number; side: number; v: number }[] = [];
  private keys = new Set<string>();
  private look = { yaw: 0, pitch: 0 };
  private walkPos = new THREE.Vector3(0, 1.7, 0);
  private drag: { x: number; y: number } | null = null;
  private ro: ResizeObserver;
  private last = 0;
  private off: (() => void)[] = [];
  mode: ViewMode = 'drone';
  cams: CamSpot[] = [];
  active: string | null = null;
  /** Kamera duvarında kutuların ekrandaki yerleri */
  tiles: { id: string; rect: () => DOMRect | undefined }[] = [];
  forward = 0;

  constructor(private el: HTMLElement, readonly m: Mahalle3D, levels: number[], private opt: CityOptions = {}) {
    const small = Math.min(window.innerWidth, window.innerHeight) < 560;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.xr.enabled = true;
    this.renderer.domElement.className = 'block h-full w-full touch-none outline-none';
    this.renderer.domElement.tabIndex = 0;
    el.appendChild(this.renderer.domElement);

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 20), skyMaterial());
    this.sky.frustumCulled = false; this.sky.renderOrder = -1;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.6;
    this.rig.add(this.main);
    this.scene.add(this.sky, this.sun, this.sun.target, this.hemi, this.world, this.context, this.rig);

    this.traffic = new Traffic(m, levels, small ? 220 : 420);
    this.build();
    this.world.add(this.traffic.group);
    this.setLevels(levels);

    this.orbit = new OrbitControls(this.main, this.renderer.domElement);
    this.orbit.enableDamping = true; this.orbit.maxPolarAngle = 1.5; this.orbit.minDistance = 25; this.orbit.maxDistance = 5000;
    this.orbit.zoomToCursor = true;
    this.home();
    this.setNight(0);
    this.bind();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.resize();
  }

  /* ---------- Sahne ---------- */

  private build() {
    const { m, world } = this;
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, ...o });
    const add = (g: THREE.BufferGeometry, mat: THREE.Material, shadow = false) => {
      const x = new THREE.Mesh(g, mat); x.receiveShadow = true; x.castShadow = shadow; world.add(x); return x;
    };
    const plain = this.plain = new THREE.Mesh(new THREE.CircleGeometry(30000, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#a9aaa3', roughness: 1 }));
    plain.position.y = -0.4; world.add(plain);
    add(flatPolygons(m.border.map((pts) => ({ pts, y: -0.1, color: '#b9b2a2' }))), std({}));
    add(flatPolygons(m.greens.map((g, i) => ({ pts: g.pts, y: -0.02 + (i % 7) * 0.006, color: GREENS[g.kind]! }))), std({}));
    if (m.water.length) add(flatPolygons(m.water.map((pts) => ({ pts, y: 0.03, color: '#3f7ea3' }))), std({ roughness: 0.12, metalness: 0.1 }));

    const order = m.roads.map((r, id) => ({ pts: r.pts, cls: r.cls, id }));
    const walk = new THREE.MeshStandardMaterial({ color: '#bdb8ae', roughness: 1, side: THREE.DoubleSide });
    add(ribbons(order.filter((r) => r.cls >= 2 && r.cls <= 5).map((r) => ({ ...r, half: HALF[r.cls]! + (r.cls === 5 ? 1.3 : 2.4), y: 0.05 }))), walk);
    // Geniş yol üstte: kavşakta ana yolun çizgileri görünür
    add(ribbons(order.map((r) => ({ ...r, half: HALF[r.cls]!, y: 0.1 + (6 - r.cls) * 0.012 }))), roadMaterial());

    const cell = 30, near = new Set<string>();
    for (const r of m.roads) if (r.cls <= 4 && r.cls >= 2) for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1]!, b = r.pts[i]!, n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 15) + 1;
      for (let k = 0; k <= n; k++) near.add(`${Math.round((a[0] + ((b[0] - a[0]) * k) / n) / cell)},${Math.round((a[1] + ((b[1] - a[1]) * k) / n) / cell)}`);
    }
    add(buildingsGeometry(m.buildings, (p) => near.has(`${Math.round(p[0] / cell)},${Math.round(p[1] / cell)}`)), facadeMaterial(), true);
    this.mosques(); this.trees(); this.lampsAndSignals(); this.peopleInit(); this.border();

    // Trafik katmanı
    const rs = order.filter((r) => r.cls <= 5);
    const g = ribbons(rs.map((r) => ({ ...r, half: HALF[r.cls]! * 0.92, y: 0.24 })));
    const info = g.getAttribute('rinfo');
    this.flowOwner = Array.from({ length: info.count }, (_, i) => info.getZ(i));
    g.setAttribute('lvl', new THREE.Float32BufferAttribute(new Float32Array(info.count * 4), 4));
    this.flow = new THREE.Mesh(g, trafficMaterial());
    world.add(this.flow);
  }

  private instanced(g: THREE.BufferGeometry, mat: THREE.Material, list: { x: number; y: number; r?: number; s?: number; c?: string }[], shadow = true) {
    const im = new THREE.InstancedMesh(g, mat, Math.max(1, list.length));
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    list.forEach((o, i) => {
      M.compose(new THREE.Vector3(o.x, 0, -o.y), q.setFromAxisAngle(up, o.r ?? 0), new THREE.Vector3().setScalar(o.s ?? 1));
      im.setMatrixAt(i, M); if (o.c) im.setColorAt(i, c.set(o.c));
    });
    im.count = list.length; im.castShadow = shadow; im.receiveShadow = shadow;
    this.world.add(im);
    return im;
  }

  private mosques() {
    const list = this.m.buildings.filter((b) => b.kind === 3);
    if (!list.length) return;
    const stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    const minaret = parts([
      [new THREE.CylinderGeometry(1.1, 1.3, 26, 12), '#e9e5db', 0, 13, 0], [new THREE.CylinderGeometry(2, 1.3, 1.1, 14), '#d8d2c4', 0, 19, 0],
      [new THREE.CylinderGeometry(0.9, 0.9, 6, 12), '#e9e5db', 0, 28.5, 0], [new THREE.ConeGeometry(1.2, 7, 12), '#6e8790', 0, 35, 0],
    ]);
    const at: { x: number; y: number; s: number }[] = [];
    for (const b of list) {
      const xs = b.pts.map((p) => p[0]), ys = b.pts.map((p) => p[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const r = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 0.36;
      if (r < 2) continue;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#7d959d', roughness: 0.45, metalness: 0.3 }));
      dome.position.set(cx, b.h, -cy); dome.castShadow = true; this.world.add(dome);
      at.push({ x: b.pts[0]![0], y: b.pts[0]![1], s: Math.max(0.6, Math.min(1.2, r / 7)) });
    }
    this.instanced(minaret, stone, at);
  }

  private trees() {
    const { m } = this, list: { x: number; y: number; r: number; s: number; c: string }[] = [];
    const tone = ['#5f8f45', '#6f9a4a', '#4d7d42', '#7da355', '#557f3c'];
    const put = (x: number, y: number, k: number) => list.push({ x, y, r: k * 6.28, s: 0.7 + k * 0.7, c: tone[Math.floor(k * 4.99)]! });
    m.trees.slice(0, 1200).forEach((t, i) => put(t[0], t[1], rnd(i)));
    m.greens.forEach((g, gi) => {
      if (g.kind === 3) return;
      const xs = g.pts.map((p) => p[0]), ys = g.pts.map((p) => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const n = Math.min(500, ((x1 - x0) * (y1 - y0)) / (g.kind === 1 ? 110 : 260));
      for (let i = 0; i < n && list.length < 2300; i++) { const p: Pt = [x0 + rnd(gi * 31 + i * 1.3) * (x1 - x0), y0 + rnd(gi * 17 + i * 2.1 + 5) * (y1 - y0)]; if (inPoly(p, g.pts)) put(p[0], p[1], rnd(i + gi)); }
    });
    m.roads.forEach((r, ri) => {
      if (r.cls < 2 || r.cls > 4) return;
      this.walkLine(r.pts, 17, (x, y, nx, ny, i) => { if (list.length < 3000 && rnd(ri + i * 3) > 0.35) { const s = i % 2 ? 1 : -1, d = HALF[r.cls]! + 1.7; put(x + nx * d * s, y + ny * d * s, rnd(ri * 5 + i)); } });
    });
    const blob = (r: number, k: number) => {
      const g = new THREE.IcosahedronGeometry(r, 1), p = g.getAttribute('position'), n = g.getAttribute('normal');
      for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i), d = v.clone().normalize(), f = 0.84 + rnd(Math.round(d.x * 9) + Math.round(d.y * 9) * 13 + Math.round(d.z * 9) * 57 + k) * 0.32; p.setXYZ(i, v.x * f, v.y * f, v.z * f); n.setXYZ(i, d.x, d.y, d.z); }
      return g;
    };
    const g = parts([[new THREE.CylinderGeometry(0.12, 0.2, 3, 6), '#7a5f45', 0, 1.5, 0], [blob(1.75, 1), '#ffffff', 0, 4.9, 0], [blob(1.4, 2), '#dfe6d4', 1, 3.9, 0.5], [blob(1.45, 3), '#d2dcc6', -0.85, 3.8, -0.75]]);
    this.treeAt = list;
    this.treeMesh = this.instanced(g, leafMaterial(), list);
  }

  private walkLine(p: Pt[], step: number, fn: (x: number, y: number, nx: number, ny: number, i: number) => void) {
    let rest = step / 2, i = 0;
    for (let k = 1; k < p.length; k++) {
      const a = p[k - 1]!, b = p[k]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!L) continue;
      while (rest <= L) { fn(a[0] + ((b[0] - a[0]) * rest) / L, a[1] + ((b[1] - a[1]) * rest) / L, -(b[1] - a[1]) / L, (b[0] - a[0]) / L, i++); rest += step; }
      rest -= L;
    }
  }

  private lampsAndSignals() {
    const { m } = this;
    const at: { x: number; y: number; r: number }[] = [], parked: { x: number; y: number; r: number; c: string }[] = [];
    const tones = ['#f1f1ef', '#d0d3d6', '#8b9097', '#2b2d31', '#7a1d1d', '#24406a', '#efeee9'];
    m.roads.forEach((r, ri) => {
      if (r.cls >= 2 && r.cls <= 5) this.walkLine(r.pts, r.cls === 5 ? 38 : 30, (x, y, nx, ny, i) => { if (at.length < 1800) { const s = i % 2 ? 1 : -1, d = HALF[r.cls]! + 0.6; at.push({ x: x + nx * d * s, y: y + ny * d * s, r: Math.atan2(-ny * s, -nx * s) }); } });
      if (r.cls === 5 || r.cls === 4) this.walkLine(r.pts, 6.2, (x, y, nx, ny, i) => {
        if (parked.length < 2600 && rnd(ri * 13 + i) > 0.52) { const d = HALF[r.cls]! + 0.25; parked.push({ x: x + nx * d, y: y + ny * d, r: Math.atan2(-nx, ny) + (rnd(i) > 0.5 ? Math.PI : 0), c: tones[Math.floor(rnd(i + ri * 7) * tones.length)]! }); }
      });
    });
    const dark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
    this.instanced(parts([[new THREE.CylinderGeometry(0.07, 0.11, 7.6, 6), '#5a5f64', 0, 3.8, 0], [new THREE.BoxGeometry(1.7, 0.09, 0.09), '#5a5f64', 0.8, 7.55, 0]]), dark, at);
    this.lamps = this.instanced(new THREE.BoxGeometry(0.7, 0.12, 0.26).translate(1.5, 7.48, 0), new THREE.MeshBasicMaterial({ color: '#ffd9a0' }), at, false);

    const pool = new THREE.PlaneGeometry(22, 22).rotateX(-Math.PI / 2).translate(1.5, 0.27, 0);
    this.instanced(pool, poolMaterial(), at, false);

    const roof = new THREE.BoxGeometry(2.4, 0.58, 1.55), p = roof.getAttribute('position');
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.68); p.setZ(i, p.getZ(i) * 0.86); }
    roof.computeVertexNormals();
    this.instanced(parts([[new THREE.BoxGeometry(4.2, 0.6, 1.72), '#ffffff', 0, 0.66, 0], [roof, '#20262c', -0.2, 1.24, 0], [new THREE.BoxGeometry(1.5, 0.05, 1.3), '#ffffff', -0.2, 1.55, 0], [new THREE.BoxGeometry(3.3, 0.36, 1.6), '#141414', 0, 0.22, 0]]),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1 }), parked);

    if (m.signals.length) {
      const s = m.signals.map(([x, y]) => ({ x: x + 5.5, y: y + 5.5 }));
      this.instanced(parts([[new THREE.CylinderGeometry(0.08, 0.1, 4, 8), '#444a50', 0, 2, 0], [new THREE.BoxGeometry(0.36, 1.05, 0.36), '#1c1f22', 0, 4.1, 0]]), dark, s);
      this.signalHeads = this.instanced(new THREE.SphereGeometry(0.21, 10, 8).translate(0, 4.35, 0), new THREE.MeshBasicMaterial({ color: '#fff' }), s.map((o) => ({ ...o, c: '#ff2a1a' })), false);
      this.signalPhase = s.map((_, i) => (i % 2 ? CYCLE / 2 : 0));
    }
  }

  private peopleInit() {
    const ok = this.m.roads.map((r, i) => ({ r, i })).filter(({ r }) => r.cls >= 3 && r.pts.length > 1);
    if (!ok.length) return;
    const n = 160, tones = ['#c0392b', '#2c3e50', '#d8d4cc', '#3f6d8c', '#7b5e3b', '#51604a', '#1f1f23', '#a35d86'];
    const g = parts([[new THREE.CapsuleGeometry(0.2, 0.62, 3, 8), '#ffffff', 0, 1.12, 0], [new THREE.CylinderGeometry(0.13, 0.1, 0.8, 7), '#30343c', 0, 0.4, 0], [new THREE.SphereGeometry(0.13, 8, 8), '#d9a57e', 0, 1.62, 0]]);
    this.people = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), n);
    this.people.castShadow = true; this.people.frustumCulled = false;
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const o = ok[Math.floor(rnd(i * 9.7) * ok.length)]!;
      this.walkers.push({ road: o.i, s: rnd(i) * this.traffic.tracks[o.i]!.len, dir: rnd(i + 50) > 0.5 ? 1 : -1, side: rnd(i + 99) > 0.5 ? 1 : -1, v: 1 + rnd(i * 3) * 0.6 });
      this.people.setColorAt(i, c.set(tones[i % tones.length]!));
    }
    this.world.add(this.people);
  }

  private border() {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const b = this.box, w = Math.max(b.x1 - b.x0, b.y1 - b.y0), H = Math.max(26, Math.min(80, w / 55));
    for (const ring of this.m.border) {
      let u = 0;
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]!, o = pos.length / 3, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        pos.push(a[0], 0.2, -a[1], b[0], 0.2, -b[1], b[0], H, -b[1], a[0], H, -a[1]);
        uv.push(u, 0, u + L, 0, u + L, 1, u, 1); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); u += L;
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const wall = new THREE.Mesh(g, borderMaterial()); this.wall = wall; wall.renderOrder = 3; this.world.add(wall);
    const line = new THREE.Mesh(ribbons(this.m.border.map((r, id) => ({ pts: [...r, r[0]!], half: Math.max(1.6, Math.min(7, w / 480)), y: 0.32, cls: 9, id }))), new THREE.MeshBasicMaterial({ color: '#ff5a00', side: THREE.DoubleSide }));
    this.edgeLine = line; this.world.add(line);
  }

  /** Komşu mahalleler: sınırın dışı soluk ve sade gösterilir */
  addContext(n: Mahalle3D) {
    const [dx, dy] = toLocal(this.m.origin, n.origin.lon, n.origin.lat);
    const b0 = this.box, reach = 450;
    const inR = ([x, y]: Pt) => x + dx > b0.x0 - reach && x + dx < b0.x1 + reach && y + dy > b0.y0 - reach && y + dy < b0.y1 + reach;
    const g = new THREE.Group(); g.position.set(dx, 0, -dy);
    const b = new THREE.Mesh(buildingsGeometry(n.buildings.filter((x) => x.kind !== 4 && inR(x.pts[0]!)), () => false, false), new THREE.MeshStandardMaterial({ color: '#cfcdc8', roughness: 1 }));
    const r = new THREE.Mesh(ribbons(n.roads.filter((x) => x.cls <= 5 && x.pts.some(inR)).map((x, id) => ({ pts: x.pts, half: HALF[x.cls]!, y: 0, cls: 9, id }))), new THREE.MeshStandardMaterial({ color: '#8e8e8c', roughness: 1, side: THREE.DoubleSide }));
    b.castShadow = b.receiveShadow = r.receiveShadow = true;
    g.add(b, r); this.context.add(g);
  }

  /** Kara parçaları (ilçeler) ve göller; kalan her yer deniz */
  addTerrain(land: GeoJSON.FeatureCollection[], lakes: GeoJSON.FeatureCollection) {
    const polys = (fc: GeoJSON.FeatureCollection, y: number, color: string) => fc.features.flatMap((f) => {
      const g = f.geometry, list = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
      return list.map((p) => ({ pts: p[0]!.slice(0, -1).map(([lon, lat]) => toLocal(this.m.origin, lon!, lat!)), y, color }));
    });
    const mesh = (list: Parameters<typeof flatPolygons>[0], roughness: number) => { const x = new THREE.Mesh(flatPolygons(list), new THREE.MeshStandardMaterial({ vertexColors: true, roughness })); x.receiveShadow = true; this.context.add(x); };
    mesh(land.flatMap((l) => polys(l, -0.8, '#b3b4a8')), 1);
    mesh(polys(lakes, -0.5, '#4f8fb3'), 0.3);
    (this.plain.material as THREE.MeshStandardMaterial).color.set('#4f8fb3'); this.plain.position.y = -2.2;
  }

  private get box() {
    const p = this.m.border.flat();
    return { x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), y0: Math.min(...p.map((q) => q[1])), y1: Math.max(...p.map((q) => q[1])) };
  }

  /* ---------- Durum ---------- */

  setLevels(levels: number[]) {
    this.traffic.setLevels(levels);
    const a = this.flow!.geometry.getAttribute('lvl') as THREE.BufferAttribute;
    const cols = LEVELS.map((l) => new THREE.Color(l.color));
    this.flowOwner.forEach((r, i) => { const l = levels[r] ?? 1, c = cols[l - 1]!; a.setXYZW(i, c.r, c.g, c.b, l); });
    a.needsUpdate = true;
  }
  setFlow(on: boolean) { this.flowOn = on; }
  setBorder(on: boolean) { this.borderOn = on; }

  setNight(n: number) {
    shared.night.value = n;
    const dir = new THREE.Vector3(0.55, 0.75, 0.42).normalize();
    this.sky.material.uniforms.uSun!.value.copy(dir);
    this.sun.userData.dir = dir;
    this.sun.color.set(n > 0.5 ? '#7f93c9' : '#fff1da'); this.sun.intensity = n > 0.5 ? 0.5 : 2.9;
    this.hemi.color.set(n > 0.5 ? '#4a568c' : '#cfe2f7'); this.hemi.groundColor.set(n > 0.5 ? '#4b3a2a' : '#8c8577'); this.hemi.intensity = n > 0.5 ? 2.4 : 0.75;
    this.scene.fog = new THREE.FogExp2(n > 0.5 ? '#171a2b' : '#c3d3df', 0.00028);
    if (this.lamps) (this.lamps.material as THREE.MeshBasicMaterial).color.set(n > 0.5 ? '#ffd08a' : '#d8d8d2');
    const pm = new THREE.PMREMGenerator(this.renderer), s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), this.sky.material));
    this.scene.environment?.dispose();
    this.scene.environment = pm.fromScene(s).texture; this.scene.environmentIntensity = n > 0.5 ? 0.5 : 0.35;
    pm.dispose();
  }

  setCams(list: CamSpot[]) {
    for (const g of this.poles.values()) this.world.remove(g);
    this.poles.clear();
    this.cams = list.map((c) => ({ ...c, at: this.poleSpot(c) }));
    for (const c of this.cams) {
      const g = new THREE.Group();
      const pole = new THREE.Mesh(parts([[new THREE.CylinderGeometry(0.1, 0.14, 7.4, 8), '#d6d9dc', 0, 3.7, 0], [new THREE.BoxGeometry(0.5, 0.8, 0.35), '#c4c8cc', 0, 1.6, 0], [new THREE.BoxGeometry(0.9, 0.3, 0.3), '#f4f4f4', 0.2, 7.5, 0], [new THREE.CylinderGeometry(0.11, 0.11, 0.1, 10).rotateZ(Math.PI / 2), '#111', 0.68, 7.5, 0]]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
      const dot = new THREE.Mesh(new THREE.SphereGeometry(3.4, 16, 12), new THREE.MeshBasicMaterial({ color: c.real ? '#e11d48' : '#562898', transparent: true, opacity: 0.88 }));
      dot.position.y = 40; dot.name = 'dot'; dot.userData.cam = c.id;
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 32, 6), dot.material); stem.position.y = 23; stem.name = 'dot';
      pole.rotation.y = c.heading; g.add(pole, dot, stem); g.position.set(c.at[0], 0, -c.at[1]);
      this.world.add(g); this.poles.set(c.id, g);
    }
    this.clearView();
  }
  /** Kameranın önünü kapatan ağaçları gizler */
  private clearView() {
    if (!this.treeMesh) return;
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    this.treeAt.forEach((t, i) => {
      const hide = this.cams.some((c) => { const dx = t.x - c.at[0], dy = t.y - c.at[1], d = Math.hypot(dx, dy); return d < 6 || (d < 26 && (dx * Math.cos(c.heading) + dy * Math.sin(c.heading)) / d > 0.6); });
      M.compose(new THREE.Vector3(t.x, 0, -t.y), q.setFromAxisAngle(up, t.r), new THREE.Vector3().setScalar(hide ? 0 : t.s)); this.treeMesh!.setMatrixAt(i, M);
    });
    this.treeMesh.instanceMatrix.needsUpdate = true;
  }
  /** Direk yolun kenarına, binaların dışına konur */
  private poleSpot(c: CamSpot): Pt {
    let best: Pt = c.at, score = -1e9;
    for (let k = 0; k < 16; k++) for (const d of [7, 10]) {
      const a = (k / 16) * Math.PI * 2, p: Pt = [c.at[0] + Math.cos(a) * d, c.at[1] + Math.sin(a) * d];
      if (this.m.buildings.some((b) => Math.abs(b.pts[0]![0] - p[0]) < 90 && Math.abs(b.pts[0]![1] - p[1]) < 90 && inPoly(p, b.pts))) continue;
      const back = -Math.cos(a - c.heading), s = back * 3 - d * 0.1 + Math.abs(Math.sin(a - c.heading));
      if (s > score) { score = s; best = p; }
    }
    return best;
  }

  private aim(c: CamSpot, cam: THREE.PerspectiveCamera, t: number) {
    const sway = Math.sin(t * 0.16 + c.at[0]) * 0.34, a = c.heading + sway;
    cam.position.set(c.at[0], 7.6, -c.at[1]);
    cam.lookAt(c.at[0] + Math.cos(a) * 30, 1.2, -(c.at[1] + Math.sin(a) * 30));
  }

  setMode(mode: ViewMode, active: string | null = this.active) {
    const from = this.mode;
    this.mode = mode; this.active = active;
    this.orbit.enabled = mode === 'drone';
    if (mode === 'yuru' && from !== 'yuru') this.standOn(this.cams.find((c) => c.id === active) ?? this.cams[0]);
    if (mode === 'drone' && from !== 'drone') this.home();
    this.main.fov = mode === 'yuru' ? 68 : 55; this.resize();
  }
  home() {
    const b = this.box, aspect = (this.el.clientWidth || 1) / (this.el.clientHeight || 1), w = Math.max(b.x1 - b.x0, b.y1 - b.y0) * Math.max(1, 1.2 / aspect), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    this.orbit?.target.set(cx, 0, -cy);
    this.main.position.set(cx + w * 0.25, w * 0.62, -cy + w * 0.78);
    this.main.lookAt(cx, 0, -cy); this.orbit?.update();
  }
  private standOn(c?: CamSpot) {
    const src = this.cams.find((x) => x.id === c?.id);
    const start = src ? this.nearestRoad(src.at) : this.nearestRoad([0, 0]);
    this.walkPos.set(start.p[0], 1.7, -start.p[1]);
    this.look = { yaw: start.dir - Math.PI / 2, pitch: 0.04 };
  }
  private nearestRoad(p: Pt) {
    let best = { d: 1e9, p, dir: 0 };
    this.m.roads.forEach((r) => { if (r.cls < 2 || r.cls > 5) return; r.pts.forEach((a, i) => { const b = r.pts[i + 1]; if (!b) return; const q: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = Math.hypot(q[0] - p[0], q[1] - p[1]) + r.cls * 4; if (d < best.d) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = HALF[r.cls]! + (r.cls === 5 ? 1 : 3.6); best = { d, p: [q[0] + ((b[1] - a[1]) / L) * o, q[1] - ((b[0] - a[0]) / L) * o], dir: Math.atan2(b[1] - a[1], b[0] - a[0]) }; } }); });
    return best;
  }
  /** Bulunulan noktanın enlem/boylamı (gerçek fotoğraf aramak için) */
  position(): { lon: number; lat: number; heading: number } {
    const c = this.mode === 'kamera' || this.mode === 'gercek' ? this.cams.find((x) => x.id === this.active) : undefined;
    const p: Pt = c ? c.at : this.mode === 'yuru' ? [this.walkPos.x, -this.walkPos.z] : [this.orbit.target.x, -this.orbit.target.z];
    const [lon, lat] = toLngLat(this.m.origin, p);
    const math = c ? c.heading : this.mode === 'yuru' ? this.look.yaw + Math.PI / 2 : 0;
    return { lon, lat, heading: (450 - (math * 180) / Math.PI) % 360 };
  }

  /* ---------- Girdi ---------- */

  private bind() {
    const d = this.renderer.domElement;
    const on = <K extends keyof WindowEventMap>(t: Window | HTMLElement, k: K, f: (e: WindowEventMap[K]) => void) => { t.addEventListener(k, f as EventListener); this.off.push(() => t.removeEventListener(k, f as EventListener)); };
    let down: { x: number; y: number } | null = null;
    on(d, 'pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; if (this.mode === 'yuru') { this.drag = { x: e.clientX, y: e.clientY }; d.setPointerCapture(e.pointerId); } d.focus({ preventScroll: true }); });
    on(d, 'pointermove', (e) => {
      if (!this.drag) return;
      this.look.yaw += (e.clientX - this.drag.x) * 0.0042; this.look.pitch = Math.max(-1.2, Math.min(1.2, this.look.pitch + (e.clientY - this.drag.y) * 0.0042));
      this.drag = { x: e.clientX, y: e.clientY };
    });
    on(d, 'pointerup', (e) => {
      this.drag = null;
      if (this.mode === 'drone' && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) {
        const r = d.getBoundingClientRect(), ray = new THREE.Raycaster();
        ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.main);
        const hit = ray.intersectObjects([...this.poles.values()].flatMap((g) => g.children.filter((c) => c.userData.cam)))[0];
        if (hit) this.opt.onPick?.(hit.object.userData.cam as string);
      }
    });
    on(d, 'keydown', (e) => { if (this.mode === 'yuru' && /^(Arrow|Key[WASD]|Shift)/.test(e.code)) { this.keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); } });
    on(window, 'keyup', (e) => { this.keys.delete(e.code); });
    on(window, 'blur', () => this.keys.clear());
  }

  private walk(dt: number) {
    const k = this.keys, has = (...c: string[]) => c.some((x) => k.has(x));
    const f = (has('ArrowUp', 'KeyW') ? 1 : 0) - (has('ArrowDown', 'KeyS') ? 1 : 0) + this.forward, side = (has('KeyD') ? 1 : 0) - (has('KeyA') ? 1 : 0);
    this.look.yaw += ((has('ArrowLeft') ? 1 : 0) - (has('ArrowRight') ? 1 : 0)) * dt * 1.5;
    if (f || side) {
      const v = (has('ShiftLeft', 'ShiftRight') ? 14 : 5) * dt, s = Math.sin(this.look.yaw), c = Math.cos(this.look.yaw);
      const nx = this.walkPos.x + (-s * f + c * side) * v, nz = this.walkPos.z + (-c * f - s * side) * v;
      const hit = (x: number, z: number) => this.m.buildings.some((b) => Math.abs(b.pts[0]![0] - x) < 120 && Math.abs(-b.pts[0]![1] - z) < 120 && inPoly([x, -z], b.pts));
      if (!hit(nx, this.walkPos.z)) this.walkPos.x = nx;
      if (!hit(this.walkPos.x, nz)) this.walkPos.z = nz;
    }
    this.main.position.copy(this.walkPos);
    this.main.rotation.set(this.look.pitch, this.look.yaw, 0, 'YXZ');
  }

  /* ---------- Döngü ---------- */

  resize() {
    if (this.renderer.xr.isPresenting) return;
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.main.aspect = w / h; this.main.updateProjectionMatrix();
  }

  private shadowAt(x: number, z: number, r: number) {
    const s = this.sun.shadow.camera, d = this.sun.userData.dir as THREE.Vector3, k = (2 * r) / this.sun.shadow.mapSize.x;
    x = Math.round(x / k) * k; z = Math.round(z / k) * k;
    this.sun.target.position.set(x, 0, z); this.sun.position.set(x + d.x * 900, d.y * 900, z + d.z * 900);
    if (s.right !== r) { s.left = s.bottom = -r; s.right = s.top = r; s.near = 100; s.far = 1800; s.updateProjectionMatrix(); }
  }

  step(dt: number) {
    shared.time.value += dt;
    this.traffic.step(dt);
    if (this.signalHeads) { const c = new THREE.Color(); this.signalPhase.forEach((p, i) => this.signalHeads!.setColorAt(i, c.set(isGreen(this.traffic.time, p) ? '#18e06a' : '#ff2a1a'))); this.signalHeads.instanceColor!.needsUpdate = true; }
    if (this.people) {
      const M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), zero = new THREE.Vector3(0, 0, 0), v = new THREE.Vector3();
      this.walkers.forEach((w, i) => {
        const t = this.traffic.tracks[w.road]!;
        w.s += w.v * w.dir * dt; if (w.s < 0 || w.s > t.len) { w.dir *= -1; w.s = Math.max(0, Math.min(t.len, w.s)); }
        let k = 1; while (k < t.cum.length - 1 && t.cum[k]! < w.s) k++;
        const a = t.pts[k - 1]!, b = t.pts[k]!, L = t.cum[k]! - t.cum[k - 1]! || 1, f = (w.s - t.cum[k - 1]!) / L, o = (HALF[t.cls]! + (t.cls === 5 ? 0.9 : 1.2)) * w.side;
        M.compose(v.set(a[0] + (b[0] - a[0]) * f - ((b[1] - a[1]) / L) * o, 0.05 + Math.abs(Math.sin(this.traffic.time * 6 + i)) * 0.04, -(a[1] + (b[1] - a[1]) * f + ((b[0] - a[0]) / L) * o)), q.setFromAxisAngle(up, Math.atan2(b[1] - a[1], b[0] - a[0])), this.mode === 'yuru' && v.distanceTo(this.walkPos) < 3.2 ? zero : one);
        this.people!.setMatrixAt(i, M);
      });
      this.people.instanceMatrix.needsUpdate = true;
    }
    if (this.renderer.xr.isPresenting) this.vrMove(dt);
    else if (this.mode === 'drone') this.orbit.update();
    else if (this.mode === 'yuru') this.walk(dt);
  }

  private dots(on: boolean) { for (const g of this.poles.values()) for (const c of g.children) if (c.name === 'dot') c.visible = on; else c.visible = this.mode === 'drone' || this.mode === 'yuru'; }

  render() {
    const r = this.renderer, t = shared.time.value;
    if (r.xr.isPresenting) { this.dots(false); this.shadowAt(this.rig.position.x, this.rig.position.z, 160); r.render(this.scene, this.main); return; }
    if (this.mode === 'gercek') return; // ekranı fotoğraf kaplar
    this.dots(this.mode === 'drone');
    // Renkli yoğunluk katmanı haritaya özgü; sokak ve kamera görüntüsü doğal kalır
    this.flow!.visible = this.flowOn && this.mode === 'drone';
    const edge = this.borderOn && (this.mode === 'drone' || this.mode === 'yuru');
    this.wall!.visible = this.edgeLine!.visible = edge;
    (this.scene.fog as THREE.FogExp2).density = this.mode === 'drone' ? 0.00007 : 0.0011;
    if (this.mode === 'duvar') {
      const base = r.domElement.getBoundingClientRect();
      r.setScissorTest(false); r.setClearColor('#0d0817'); r.clear(); r.setScissorTest(true);
      for (const tile of this.tiles) {
        const c = this.cams.find((x) => x.id === tile.id), q = tile.rect();
        if (!c || !q || q.bottom < base.top || q.top > base.bottom) continue;
        const x = q.left - base.left, y = base.bottom - q.bottom;
        r.setViewport(x, y, q.width, q.height); r.setScissor(x, y, q.width, q.height);
        this.cctv.aspect = q.width / q.height; this.cctv.updateProjectionMatrix();
        this.aim(c, this.cctv, t); this.shadowAt(c.at[0] + Math.cos(c.heading) * 40, -(c.at[1] + Math.sin(c.heading) * 40), 130);
        r.render(this.scene, this.cctv);
      }
      r.setScissorTest(false); r.setViewport(0, 0, base.width, base.height);
      return;
    }
    if (this.mode === 'kamera') {
      const c = this.cams.find((x) => x.id === this.active) ?? this.cams[0];
      if (c) { this.cctv.aspect = this.main.aspect; this.cctv.updateProjectionMatrix(); this.aim(c, this.cctv, t); this.shadowAt(c.at[0] + Math.cos(c.heading) * 50, -(c.at[1] + Math.sin(c.heading) * 50), 150); r.render(this.scene, this.cctv); return; }
    }
    if (this.mode === 'yuru') this.shadowAt(this.walkPos.x, this.walkPos.z, 150);
    else { const d = this.main.position.distanceTo(this.orbit.target); this.shadowAt(this.orbit.target.x, this.orbit.target.z, Math.max(150, Math.min(900, Math.round((d * 0.75) / 100) * 100))); }
    r.render(this.scene, this.main);
  }

  start() {
    this.renderer.setAnimationLoop((now) => {
      const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
      this.last = now; this.step(dt); this.render();
    });
  }

  /* ---------- Sanal gerçeklik gözlüğü ---------- */

  async enterVr() {
    const s = await navigator.xr!.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
    const n = this.nearestRoad(this.mode === 'yuru' ? [this.walkPos.x, -this.walkPos.z] : this.cams[0]?.at ?? [0, 0]);
    this.rig.position.set(n.p[0], 0.05, -n.p[1]); this.main.position.set(0, 0, 0); this.main.rotation.set(0, 0, 0);
    s.addEventListener('end', () => { this.rig.position.set(0, 0, 0); this.rig.rotation.set(0, 0, 0); this.setMode('drone'); this.home(); });
    await this.renderer.xr.setSession(s);
  }
  private vrMove(dt: number) {
    for (const src of this.renderer.xr.getSession()?.inputSources ?? []) {
      const a = src.gamepad?.axes;
      if (!a || a.length < 4) continue;
      const x = a[2]!, y = a[3]!;
      if (src.handedness === 'right') { if (Math.abs(x) > 0.3) this.rig.rotation.y -= x * dt * 1.2; }
      else if (Math.hypot(x, y) > 0.15) { const d = new THREE.Vector3(); this.main.getWorldDirection(d); d.y = 0; d.normalize(); this.rig.position.addScaledVector(d, -y * dt * 5); this.rig.position.addScaledVector(new THREE.Vector3(-d.z, 0, d.x), x * dt * 5); }
    }
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.off.forEach((f) => f()); this.ro.disconnect(); this.orbit.dispose();
    this.scene.traverse((o) => { const x = o as THREE.Mesh; x.geometry?.dispose(); (Array.isArray(x.material) ? x.material : x.material ? [x.material] : []).forEach((q) => q.dispose()); });
    this.scene.environment?.dispose(); this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
