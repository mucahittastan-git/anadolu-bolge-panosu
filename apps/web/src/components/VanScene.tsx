import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import * as THREE from 'three';

/**
 * Three.js sahnesi: kamera şubenin yükleme rampasında, açık kepenkten dışarı bakıyor.
 * Kargo aracı geri geri rampaya yanaşır, arka kapılar açılır ve içinden
 * araç indirme yapacak kişilerin isim kartları çıkar.
 */
export interface VanSceneHandle { play: () => void; showFinal: () => void }

interface Props {
  names: string[];
  subtitle: string;
  muted: boolean;
  /** true ise sahne animasyonsuz, son haliyle açılır */
  startFinal?: boolean;
  onPhase?: (p: Phase) => void;
  ref?: Ref<VanSceneHandle>;
}
export type Phase = 'idle' | 'reversing' | 'opening' | 'reveal' | 'done';

const ORANGE = 0xff6000;
const PLUM = 0x562898;

/* Zaman çizelgesi (saniye) */
const T_REV_END = 5.2;
const T_DOOR_START = 5.7;
const T_DOOR_END = 7.0;
const T_CARD_START = 7.0;
const T_CARD_END = 8.8;
const T_DONE = 9.4;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const easeOutBack = (x: number) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2; };

/* ---------- yardımcı dokular ---------- */
function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function fitText(g: CanvasRenderingContext2D, text: string, maxW: number, size: number, weight = 700, family = '"Space Grotesk Variable", "Inter Variable", system-ui, sans-serif') {
  let s = size;
  do { g.font = `${weight} ${s}px ${family}`; s -= 2; } while (g.measureText(text).width > maxW && s > 20);
}

function nameCardTexture(name: string, order: number, subtitle: string) {
  return canvasTexture(1024, 300, (g) => {
    g.clearRect(0, 0, 1024, 300);
    g.shadowColor = 'rgba(42,20,80,.35)'; g.shadowBlur = 24; g.shadowOffsetY = 8;
    roundRect(g, 18, 14, 988, 262, 34); g.fillStyle = '#ffffff'; g.fill();
    g.shadowColor = 'transparent';
    roundRect(g, 18, 14, 988, 262, 34); g.save(); g.clip();
    g.fillStyle = '#ff6000'; g.fillRect(18, 14, 26, 262);
    g.restore();
    // sıra rozeti
    g.beginPath(); g.arc(140, 145, 62, 0, Math.PI * 2); g.fillStyle = '#562898'; g.fill();
    g.fillStyle = '#fff'; g.font = '700 70px "Space Grotesk Variable", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(order), 140, 150);
    g.textAlign = 'left';
    g.fillStyle = '#ff6000'; g.font = '600 34px "Inter Variable", system-ui, sans-serif';
    g.fillText(subtitle.toLocaleUpperCase('tr-TR'), 236, 92);
    g.fillStyle = '#1a1024';
    fitText(g, name, 740, 84);
    g.fillText(name, 236, 178);
  });
}

function plateTexture() {
  return canvasTexture(512, 112, (g) => {
    g.fillStyle = '#fff'; roundRect(g, 0, 0, 512, 112, 12); g.fill();
    g.fillStyle = '#1e3a8a'; g.fillRect(0, 0, 64, 112);
    g.fillStyle = '#fff'; g.font = '700 34px Inter Variable, sans-serif'; g.textAlign = 'center'; g.fillText('TR', 32, 92);
    g.fillStyle = '#111'; g.font = '700 70px Inter Variable, sans-serif'; g.textBaseline = 'middle';
    g.fillText('34 TMS 2026', 290, 60);
    g.strokeStyle = '#111'; g.lineWidth = 6; roundRect(g, 3, 3, 506, 106, 10); g.stroke();
  });
}

function signTexture() {
  return canvasTexture(1024, 160, (g) => {
    g.fillStyle = '#562898'; g.fillRect(0, 0, 1024, 160);
    g.fillStyle = '#ff6000'; g.fillRect(0, 140, 1024, 20);
    g.fillStyle = '#fff'; g.font = '700 84px "Space Grotesk Variable", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('ANADOLU ŞUBE · RAMPA 1', 512, 76);
  });
}

function doorTexture(side: 'L' | 'R') {
  return canvasTexture(512, 1024, (g) => {
    g.fillStyle = '#ff6000'; g.fillRect(0, 0, 512, 1024);
    g.fillStyle = '#562898'; g.fillRect(0, 610, 512, 90);
    g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(side === 'L' ? 500 : 0, 0, 12, 1024);
    g.fillStyle = '#fff'; g.font = '700 120px "Space Grotesk Variable", sans-serif'; g.textBaseline = 'middle';
    g.textAlign = side === 'L' ? 'right' : 'left';
    g.fillText(side === 'L' ? 'KAR' : 'GO', side === 'L' ? 500 : 12, 470);
    g.font = '600 46px Inter Variable, sans-serif';
    g.fillText(side === 'L' ? 'ARAÇ İND' : 'İRME', side === 'L' ? 500 : 12, 656);
  });
}

/* ---------- araç ---------- */
function buildVan() {
  const van = new THREE.Group(); // orijin: arka tampon, zemin, orta. Ön taraf -z yönünde.
  const std = (color: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, ...o });
  const body = std(ORANGE, { roughness: 0.4 });
  const inner = std(0xd9d2e3, { roughness: 0.9, side: THREE.DoubleSide });
  const dark = std(0x231b2c, { roughness: 0.8 });
  const glass = std(0x1c2433, { roughness: 0.1, metalness: 0.6 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = van) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m;
  };
  const W = 2.1, H = 2.15, L = 3.7, Y0 = 0.62, TH = 0.06;
  // kasa (içi görünsün diye ayrı paneller)
  add(new THREE.BoxGeometry(W, TH, L), body, 0, Y0, -L / 2);            // taban
  add(new THREE.BoxGeometry(W, TH, L), body, 0, Y0 + H, -L / 2);        // tavan
  add(new THREE.BoxGeometry(TH, H, L), body, -W / 2, Y0 + H / 2, -L / 2);
  add(new THREE.BoxGeometry(TH, H, L), body, W / 2, Y0 + H / 2, -L / 2);
  add(new THREE.BoxGeometry(W, H, TH), body, 0, Y0 + H / 2, -L);
  // iç kaplama
  add(new THREE.BoxGeometry(W - 0.14, 0.02, L - 0.1), inner, 0, Y0 + TH / 2 + 0.01, -L / 2);
  add(new THREE.PlaneGeometry(L - 0.1, H - 0.1), inner, -W / 2 + 0.04, Y0 + H / 2, -L / 2).rotation.y = Math.PI / 2;
  add(new THREE.PlaneGeometry(L - 0.1, H - 0.1), inner, W / 2 - 0.04, Y0 + H / 2, -L / 2).rotation.y = -Math.PI / 2;
  add(new THREE.PlaneGeometry(W - 0.1, H - 0.1), inner, 0, Y0 + H / 2, -L + 0.04);
  // yan şerit
  const stripe = std(PLUM);
  add(new THREE.BoxGeometry(0.01, 0.22, L), stripe, -W / 2 - 0.035, Y0 + 0.75, -L / 2);
  add(new THREE.BoxGeometry(0.01, 0.22, L), stripe, W / 2 + 0.035, Y0 + 0.75, -L / 2);
  // arka çerçeve
  add(new THREE.BoxGeometry(W + 0.04, 0.1, 0.08), body, 0, Y0 + H, 0.0);
  add(new THREE.BoxGeometry(0.1, H, 0.08), body, -W / 2, Y0 + H / 2, 0);
  add(new THREE.BoxGeometry(0.1, H, 0.08), body, W / 2, Y0 + H / 2, 0);
  // kabin
  add(new THREE.BoxGeometry(W, 1.55, 1.7), body, 0, 0.62 + 0.78, -L - 0.85);
  add(new THREE.BoxGeometry(W - 0.02, 0.55, 1.1), body, 0, 0.62 + 0.28, -L - 2.0);
  add(new THREE.BoxGeometry(W - 0.1, 0.7, 0.04), glass, 0, 1.75, -L - 1.72).rotation.x = -0.35;
  add(new THREE.BoxGeometry(0.04, 0.55, 0.9), glass, -W / 2 - 0.005, 1.7, -L - 0.9);
  add(new THREE.BoxGeometry(0.04, 0.55, 0.9), glass, W / 2 + 0.005, 1.7, -L - 0.9);
  // şasi ve tampon
  add(new THREE.BoxGeometry(W - 0.2, 0.28, L + 2.2), dark, 0, 0.5, -L / 2 - 0.9);
  add(new THREE.BoxGeometry(W + 0.06, 0.22, 0.22), dark, 0, 0.42, 0.06);
  // basamak
  add(new THREE.BoxGeometry(0.9, 0.06, 0.32), std(0x9aa0a8, { metalness: 0.7, roughness: 0.3 }), 0, 0.3, 0.12);
  // plaka
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.114), new THREE.MeshBasicMaterial({ map: plateTexture() }));
  plate.position.set(0, 0.42, 0.18); van.add(plate);
  // stop ve geri vites lambaları
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x7a0b0b, emissive: 0xff1a1a, emissiveIntensity: 0.25 });
  const revMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0xffffff, emissiveIntensity: 0 });
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.12, 0.42, 0.06), tailMat, s * (W / 2 + 0.02), Y0 + 0.4, 0.04);
    add(new THREE.BoxGeometry(0.12, 0.14, 0.06), revMat, s * (W / 2 + 0.02), Y0 + 0.08, 0.04);
  }
  // tekerlekler
  const wheels: THREE.Object3D[] = [];
  const tire = std(0x15121a, { roughness: 0.95 });
  const rim = std(0xb9bec6, { metalness: 0.8, roughness: 0.3 });
  for (const z of [-0.85, -L - 1.55]) for (const s of [-1, 1]) {
    const w = new THREE.Group(); w.position.set(s * 0.98, 0.4, z); van.add(w);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 28), tire); t.rotation.z = Math.PI / 2; t.castShadow = true; w.add(t);
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.32, 6), rim); r.rotation.z = Math.PI / 2; w.add(r);
    wheels.push(w);
  }
  // arka kapılar (menteşe dış kenarda)
  const doors: THREE.Group[] = [];
  for (const side of ['L', 'R'] as const) {
    const s = side === 'L' ? -1 : 1;
    const pivot = new THREE.Group(); pivot.position.set(s * (W / 2), Y0 + H / 2 + 0.02, 0.06); van.add(pivot);
    const mats = [body, body, body, body, new THREE.MeshStandardMaterial({ map: doorTexture(side), roughness: 0.45 }), inner];
    const d = new THREE.Mesh(new THREE.BoxGeometry(W / 2 - 0.01, H - 0.02, 0.05), mats);
    d.position.set(-s * (W / 4), 0, 0); d.castShadow = true; pivot.add(d);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.04), rim);
    handle.position.set(-s * (W / 2 - 0.12), -0.1, 0.05); pivot.add(handle);
    doors.push(pivot);
  }
  // kasadaki koliler
  const box = std(0xc69a5b, { roughness: 0.95 });
  const tape = std(0xe8d5b0, { roughness: 0.9 });
  const parcels: [number, number, number, number, number, number][] = [
    [-0.55, 0.3, -3.1, 0.8, 0.6, 0.7], [0.45, 0.25, -3.2, 0.9, 0.5, 0.6], [-0.6, 0.8, -3.15, 0.6, 0.4, 0.55],
    [0.5, 0.7, -3.0, 0.7, 0.45, 0.6], [0.0, 1.15, -3.2, 0.7, 0.35, 0.5], [-0.7, 0.22, -2.3, 0.5, 0.44, 0.5],
    [0.7, 0.2, -2.4, 0.45, 0.4, 0.45],
  ];
  for (const [x, y, z, w, h, d] of parcels) {
    const m = add(new THREE.BoxGeometry(w, h, d), box, x, Y0 + TH + y, z);
    add(new THREE.BoxGeometry(w + 0.005, 0.02, 0.1), tape, 0, h / 2, 0, m);
  }
  // kasa içi lamba
  const light = new THREE.PointLight(0xfff1d6, 0, 6, 1.6);
  light.position.set(0, Y0 + H - 0.25, -1.4); van.add(light);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.12), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff1d6, emissiveIntensity: 0 }));
  lamp.position.copy(light.position).add(new THREE.Vector3(0, 0.2, 0)); van.add(lamp);
  return { van, wheels, doors, light, lamp, tailMat, revMat, floorY: Y0 + TH };
}

/* ---------- çevre ---------- */
function buildWorld(scene: THREE.Scene) {
  const std = (color: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; m.castShadow = true; scene.add(m); return m;
  };
  // asfalt
  const asphalt = canvasTexture(512, 512, (g) => {
    g.fillStyle = '#4a4752'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.07})`; g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2); }
  });
  asphalt.wrapS = asphalt.wrapT = THREE.RepeatWrapping; asphalt.repeat.set(12, 12);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2; ground.position.z = -30; ground.receiveShadow = true; scene.add(ground);
  // park çizgileri (sarı)
  const yellow = new THREE.MeshBasicMaterial({ color: 0xf5c518 });
  for (const x of [-1.65, 1.65, -4.95, 4.95]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 9), yellow); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.01, -4.8); scene.add(m); }
  const stop = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 0.14), yellow); stop.rotation.x = -Math.PI / 2; stop.position.set(0, 0.01, -0.6); scene.add(stop);
  // şube binası: rampa ve kepenk çerçevesi (kamera içeride)
  const wall = std(0xece7f2, { roughness: 0.9 });
  const concrete = std(0xb4aebb);
  add(new THREE.BoxGeometry(30, 1.25, 4), concrete, 0, 0.625, 2.0);           // rampa platformu
  add(new THREE.BoxGeometry(2.6, 0.04, 0.6), std(0x8f949c, { metalness: 0.7, roughness: 0.4 }), 0, 1.27, 0.25); // köprü sacı
  for (const x of [-1.5, 1.5]) {                                                // tampon lastikleri
    add(new THREE.BoxGeometry(0.35, 0.45, 0.25), std(0x1a1a1a), x, 0.95, -0.12);
  }
  add(new THREE.BoxGeometry(12, 6, 0.4), wall, -7.9, 3, 0.2);                   // sol duvar
  add(new THREE.BoxGeometry(12, 6, 0.4), wall, 7.9, 3, 0.2);                    // sağ duvar
  add(new THREE.BoxGeometry(3.8, 1.6, 0.4), wall, 0, 5.2, 0.2);                 // kepenk üstü
  // kepenk (yukarı toplanmış)
  add(new THREE.BoxGeometry(3.8, 0.5, 0.5), std(0x9aa0a8, { metalness: 0.6, roughness: 0.35 }), 0, 4.15, 0.05);
  // sarı-siyah ikaz bandı
  const hazard = canvasTexture(256, 32, (g) => { for (let i = -2; i < 18; i++) { g.fillStyle = i % 2 ? '#111' : '#f5c518'; g.beginPath(); g.moveTo(i * 16, 32); g.lineTo(i * 16 + 16, 0); g.lineTo(i * 16 + 32, 0); g.lineTo(i * 16 + 16, 32); g.fill(); } });
  hazard.wrapS = THREE.RepeatWrapping; hazard.repeat.set(4, 1);
  const hz = new THREE.Mesh(new THREE.PlaneGeometry(30, 0.22), new THREE.MeshBasicMaterial({ map: hazard })); hz.position.set(0, 1.14, 0.005); scene.add(hz);
  // rampa kenarında, içeriden görünen ikaz şeridi
  const edgeTex = hazard.clone(); edgeTex.repeat.set(1, 1); edgeTex.needsUpdate = true;
  const edge = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 0.24), new THREE.MeshBasicMaterial({ map: edgeTex }));
  edge.rotation.x = -Math.PI / 2; edge.position.set(0, 1.256, 0.75); scene.add(edge);
  // tabela
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.56), new THREE.MeshBasicMaterial({ map: signTexture() }));
  sign.position.set(0, 4.75, -0.01); sign.rotation.y = Math.PI; scene.add(sign);
  // karşı taraftaki binalar
  const colors = [0xd8cfe6, 0xc9bedc, 0xe6ddd3, 0xbfb4cf, 0xd4cbe0];
  for (let i = 0; i < 9; i++) {
    const h = 6 + ((i * 37) % 9);
    add(new THREE.BoxGeometry(7, h, 6), std(colors[i % colors.length]!), -28 + i * 7.2, h / 2, -58);
  }
  // kaldırım ve ağaçlar
  add(new THREE.BoxGeometry(120, 0.18, 3), std(0xa8a2b0), 0, 0.09, -52);
  const leaf = std(0x5d8a4a), trunk = std(0x6b4b33);
  for (let i = 0; i < 8; i++) {
    const x = -24 + i * 7; add(new THREE.CylinderGeometry(0.15, 0.2, 1.6), trunk, x, 0.8, -51.5);
    add(new THREE.SphereGeometry(1.1, 12, 10), leaf, x, 2.2, -51.5);
  }
}

/* ---------- konfeti ---------- */
function buildConfetti(n: number) {
  const geo = new THREE.PlaneGeometry(0.07, 0.12);
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: false });
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  const palette = [0xff6000, 0x562898, 0xf5c518, 0xffffff, 0x2bb673].map((c) => new THREE.Color(c));
  const parts = Array.from({ length: n }, (_, i) => {
    mesh.setColorAt(i, palette[i % palette.length]!);
    return { p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), rv: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8) };
  });
  mesh.visible = false;
  return { mesh, parts };
}

/* ---------- bileşen ---------- */
export function VanScene({ names, subtitle, muted, startFinal, onPhase, ref }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const api = useRef<VanSceneHandle | null>(null);
  const startFinalRef = useRef(startFinal);
  startFinalRef.current = startFinal;
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const phaseCb = useRef(onPhase);
  phaseCb.current = onPhase;

  useImperativeHandle(ref, () => ({ play: () => api.current?.play(), showFinal: () => api.current?.showFinal() }), []);

  const namesKey = names.join('|') + '#' + subtitle;
  useEffect(() => {
    const host = hostRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf3c9a0);
    scene.fog = new THREE.Fog(0xf3c9a0, 30, 75);
    // gökyüzü: gün batımı geçişi
    const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 24, 12), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x6b4fb0) }, bottom: { value: new THREE.Color(0xffb27a) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = smoothstep(-0.05, 0.6, vP.y); gl_FragColor = vec4(mix(bottom, top, h), 1.0); }',
    }));
    scene.add(sky);

    scene.add(new THREE.HemisphereLight(0xfff2e6, 0x4a3b5c, 1.1));
    const sun = new THREE.DirectionalLight(0xffe2c4, 2.2);
    sun.position.set(-12, 18, -10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 70 });
    sun.shadow.bias = -0.0008;
    scene.add(sun);
    const dockLight = new THREE.PointLight(0xffffff, 6, 14, 1.5);
    dockLight.position.set(0, 4.6, 1.6);
    scene.add(dockLight);

    buildWorld(scene);
    const V = buildVan();
    scene.add(V.van);

    // isim kartları
    const cards = names.map((n, i) => {
      const tex = nameCardTexture(n, i + 1, subtitle);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4 * 300 / 1024), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false }));
      m.visible = false; m.renderOrder = 10;
      scene.add(m);
      return m;
    });
    const confetti = buildConfetti(140);
    scene.add(confetti.mesh);

    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
    const camBase = new THREE.Vector3();
    const look = new THREE.Vector3(0, 1.6, -6);
    const resize = () => {
      const w = host.clientWidth || 1, h = host.clientHeight || 1;
      const aspect = w / h;
      renderer.setSize(w, h, false);
      camera.aspect = aspect;
      // dikey ekranda aracın tamamı sığsın diye görüş açısını genişlet, kamerayı geri çek
      camera.fov = aspect < 1 ? 60 : aspect < 1.4 ? 52 : 46;
      camBase.set(0, aspect < 1 ? 2.45 : 2.5, aspect < 1 ? 3.7 : aspect < 1.4 ? 3.3 : 3.0);
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    /* araç yolu: soldan kavis çizerek geri geri gelir */
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-14, 0, -42), new THREE.Vector3(-9, 0, -28), new THREE.Vector3(-2.5, 0, -14), new THREE.Vector3(0, 0, -6), new THREE.Vector3(0, 0, -0.35),
    ]);
    const pathLen = path.getLength();

    /* ses: geri vites uyarısı */
    let audio: AudioContext | null = null;
    let lastBeep = -1;
    const beep = (freq = 1150, dur = 0.22) => {
      if (mutedRef.current) return;
      try {
        audio ??= new AudioContext();
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = 'square'; o.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, audio.currentTime);
        g.gain.exponentialRampToValueAtTime(0.06, audio.currentTime + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
        o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur + 0.02);
      } catch { /* ses desteklenmiyor */ }
    };
    const chime = () => { beep(880, 0.18); setTimeout(() => beep(1320, 0.3), 150); };

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let start: number | null = null; // oynatma başlangıcı (ms), null: beklemede
    let t = 0;
    let phase: Phase = 'idle';
    const setPhase = (p: Phase) => { if (p !== phase) { phase = p; phaseCb.current?.(p); } };
    let confettiOn = false;

    const tmpQ = new THREE.Vector3();
    const tan = new THREE.Vector3();
    const camDir = new THREE.Vector3();
    const camRight = new THREE.Vector3();
    const camUp = new THREE.Vector3();

    const layoutCard = (m: THREE.Mesh, i: number, k: number) => {
      // hedef: kameranın önünde, ekran genişliğine sığacak boyutta
      const d = 1.9;
      const visH = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const visW = visH * camera.aspect;
      const baseW = 2.4;
      const scale = Math.min(1, (visW * (camera.aspect > 1.2 ? 0.5 : camera.aspect > 0.95 ? 0.66 : 0.86)) / baseW);
      const cardH = baseW * (300 / 1024) * scale;
      camera.getWorldDirection(camDir);
      camRight.crossVectors(camDir, camera.up).normalize();
      camUp.crossVectors(camRight, camDir).normalize();
      const n = cards.length;
      const gap = cardH * 1.08;
      const yOff = ((n - 1) / 2 - i) * gap + visH * 0.12;
      const target = camera.position.clone().addScaledVector(camDir, d).addScaledVector(camUp, yOff);
      // başlangıç: kasanın içi
      const from = V.van.localToWorld(tmpQ.set(i === 0 ? -0.3 : 0.3, V.floorY + 0.9, -1.6));
      const e = easeOutBack(k);
      m.position.lerpVectors(from, target, clamp01(e));
      if (e > 1) m.position.addScaledVector(camUp, (e - 1) * 0.3);
      m.scale.setScalar(THREE.MathUtils.lerp(0.25, scale, clamp01(e)));
      m.quaternion.copy(camera.quaternion);
      m.rotateZ((1 - clamp01(k)) * (i === 0 ? -0.5 : 0.5));
    };

    const apply = (time: number) => {
      t = time;
      // 1) geri geri yanaşma
      const kRev = clamp01(time / T_REV_END);
      const u = easeOutCubic(kRev);
      path.getPointAt(u, V.van.position);
      path.getTangentAt(u, tan);
      // araç arkası yolun ilerleme yönüne bakar; ön taraf -z olduğu için heading = yön açısı
      V.van.rotation.y = Math.atan2(tan.x, tan.z);
      for (const w of V.wheels) w.rotation.x = -u * pathLen / 0.4;
      // duruşta süspansiyon sallanması
      const sinceStop = time - T_REV_END;
      V.van.position.y = sinceStop > 0 && sinceStop < 1.2 ? Math.sin(sinceStop * 14) * 0.03 * (1 - sinceStop / 1.2) : 0;
      V.van.rotation.x = sinceStop > 0 && sinceStop < 1.2 ? Math.sin(sinceStop * 14) * 0.012 * (1 - sinceStop / 1.2) : 0;
      const reversing = time > 0 && kRev < 1;
      V.revMat.emissiveIntensity = reversing ? 2.2 : 0;
      V.tailMat.emissiveIntensity = reversing && kRev > 0.75 ? 2.5 : time > T_REV_END && time < T_REV_END + 0.4 ? 2.5 : 0.25;
      // 2) kapılar
      const kDoor = easeInOut(clamp01((time - T_DOOR_START) / (T_DOOR_END - T_DOOR_START)));
      V.doors[0]!.rotation.y = -kDoor * 1.95;
      V.doors[1]!.rotation.y = kDoor * 1.95;
      V.light.intensity = kDoor * 9;
      (V.lamp.material as THREE.MeshStandardMaterial).emissiveIntensity = kDoor * 3;
      // 3) kamera: yanaşırken hafif takip, sonra sabit
      const camK = easeInOut(clamp01((time - 3.5) / 3));
      camera.position.copy(camBase).add(tmpQ.set(Math.sin(time * 0.6) * 0.08 * (1 - camK), 0, 0));
      camera.position.y += (1 - camK) * 0.35;
      look.set(THREE.MathUtils.clamp(V.van.position.x, -6, 6) * (1 - camK) * 0.12, 1.5, -6 + camK * 1.5);
      camera.lookAt(look);
      camera.updateMatrixWorld();
      // 4) kartlar
      cards.forEach((m, i) => {
        const k = clamp01((time - T_CARD_START - i * 0.45) / (T_CARD_END - T_CARD_START - 0.45));
        m.visible = k > 0;
        if (k > 0) layoutCard(m, i, k);
        if (k >= 1) m.position.addScaledVector(camUp, Math.sin(time * 1.6 + i) * 0.015);
      });
      // faz bildirimleri
      setPhase(time <= 0 ? 'idle' : time < T_REV_END ? 'reversing' : time < T_CARD_START ? 'opening' : time < T_DONE ? 'reveal' : 'done');
    };

    const fireConfetti = () => {
      confettiOn = true; confetti.mesh.visible = true;
      const origin = V.van.localToWorld(new THREE.Vector3(0, V.floorY + 1, 0.2));
      for (const c of confetti.parts) {
        c.p.copy(origin).add(new THREE.Vector3((Math.random() - 0.5) * 1.6, Math.random() * 0.8, 0));
        c.v.set((Math.random() - 0.5) * 5, 4 + Math.random() * 4, 2 + Math.random() * 4);
      }
    };
    const m4 = new THREE.Matrix4();
    const qq = new THREE.Quaternion();
    const one = new THREE.Vector3(1, 1, 1);
    const stepConfetti = (dt: number) => {
      if (!confettiOn) return;
      let alive = 0;
      confetti.parts.forEach((c, i) => {
        c.v.y -= 6 * dt; c.v.multiplyScalar(1 - 1.2 * dt);
        c.p.addScaledVector(c.v, dt);
        if (c.p.y < 0.02) { c.p.y = 0.02; c.v.set(0, 0, 0); } else alive++;
        c.r.x += c.rv.x * dt; c.r.y += c.rv.y * dt; c.r.z += c.rv.z * dt;
        m4.compose(c.p, qq.setFromEuler(c.r), one);
        confetti.mesh.setMatrixAt(i, m4);
      });
      confetti.mesh.instanceMatrix.needsUpdate = true;
      if (!alive) confettiOn = false;
    };

    let raf = 0;
    let last = performance.now();
    let cardFired = false;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (start !== null) {
        const time = (now - start) / 1000;
        apply(time);
        // geri vites bip sesi
        if (time > 0 && time < T_REV_END - 0.2) { const b = Math.floor(time / 0.6); if (b !== lastBeep) { lastBeep = b; beep(); } }
        if (!cardFired && time >= T_CARD_START + 0.3) { cardFired = true; fireConfetti(); chime(); }
        if (time >= T_DONE + 20) start = now - T_DONE * 1000; // uzun süre sonra zamanı sabitle (taşma olmasın)
      } else {
        apply(t);
      }
      stepConfetti(dt);
      renderer.render(scene, camera);
    };
    apply(0);
    raf = requestAnimationFrame(loop);

    api.current = {
      play: () => {
        if (audio?.state === 'suspended') void audio.resume();
        if (!audio && !mutedRef.current) { try { audio = new AudioContext(); } catch { /* yok */ } }
        lastBeep = -1; cardFired = false; confettiOn = false; confetti.mesh.visible = false;
        if (reduced) { start = performance.now() - T_DONE * 1000; return; }
        start = performance.now();
      },
      showFinal: () => { cardFired = true; start = performance.now() - T_DONE * 1000; },
    };
    if (startFinalRef.current) api.current.showFinal();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      api.current = null;
      void audio?.close();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) { (mat as THREE.MeshStandardMaterial).map?.dispose(); mat.dispose(); }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [namesKey]);

  return <div ref={hostRef} className="absolute inset-0" />;
}
