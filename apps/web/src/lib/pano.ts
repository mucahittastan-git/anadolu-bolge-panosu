import * as THREE from 'three';

/** 360° fotoğrafı kürenin içine, düz fotoğrafı kavisli perdeye giydirir; geçişlerde ileri doğru süzülür */
export class Pano {
  private r = new THREE.WebGLRenderer({ antialias: true });
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(75, 1, 0.1, 200);
  private cur: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
  private old: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
  private yaw = 0; private pitch = 0; private fade = 1; private drag: { x: number; y: number } | null = null;
  private idle = 0; private last = 0; private ro: ResizeObserver; private first = true; private seq = 0;
  private pano = true; private center = 0;
  autoRotate = true;

  constructor(private el: HTMLElement) {
    this.r.setPixelRatio(Math.min(devicePixelRatio, 2));
    const d = this.r.domElement; d.className = 'block h-full w-full cursor-grab touch-none active:cursor-grabbing'; el.appendChild(d);
    d.onpointerdown = (e) => { this.drag = { x: e.clientX, y: e.clientY }; d.setPointerCapture(e.pointerId); };
    d.onpointermove = (e) => { if (!this.drag) return; const k = this.cam.fov / d.clientHeight; this.yaw -= (e.clientX - this.drag.x) * k; this.pitch = Math.max(-80, Math.min(80, this.pitch + (e.clientY - this.drag.y) * k)); this.drag = { x: e.clientX, y: e.clientY }; this.idle = 0; };
    d.onpointerup = d.onpointercancel = () => { this.drag = null; };
    d.onwheel = (e) => { e.preventDefault(); this.cam.fov = Math.max(30, Math.min(95, this.cam.fov + e.deltaY * 0.03)); this.cam.updateProjectionMatrix(); };
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(el); this.resize();
    this.r.setAnimationLoop((t) => { const dt = Math.min(0.05, (t - this.last) / 1000 || 0); this.last = t; this.step(dt); this.render(); });
  }
  get heading() { return this.yaw; }
  resize() { const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1; this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }

  async show(url: string, heading: number, pano: boolean, look?: number) {
    const my = ++this.seq;
    const tex = await new THREE.TextureLoader().setCrossOrigin('anonymous').loadAsync(url);
    if (my !== this.seq) { tex.dispose(); return; }
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const img = tex.image as { width: number; height: number };
    const span = pano ? Math.PI * 2 : 1.25, tall = pano ? Math.PI : (span * img.height) / img.width;
    const g = pano ? new THREE.SphereGeometry(50, 64, 40) : new THREE.SphereGeometry(50, 48, 32, Math.PI - span / 2, span, Math.PI / 2 - tall / 2, tall);
    g.scale(-1, 1, 1);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false }));
    m.rotation.y = -(heading * Math.PI) / 180 - Math.PI / 2;
    this.drop(this.old); this.old = this.cur; this.cur = m; m.renderOrder = 2; if (this.old) this.old.renderOrder = 1;
    this.scene.add(m); this.fade = this.first ? 0.6 : 0;
    if (this.first || !pano) { this.yaw = look ?? heading; this.pitch = 0; }
    this.first = false; this.pano = pano; this.center = heading;
  }
  private drop(m: typeof this.cur) { if (!m) return; this.scene.remove(m); m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }
  step(dt: number) {
    this.idle += dt;
    if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / 0.8); if (this.cur) this.cur.material.opacity = this.fade; if (this.fade === 1) { this.drop(this.old); this.old = null; } }
    if (!this.drag && this.idle > 2 && this.autoRotate) this.yaw = this.pano ? this.yaw + dt * 2.4 : this.center + Math.sin(this.last / 4000) * 7;
    const y = (this.yaw * Math.PI) / 180, p = (this.pitch * Math.PI) / 180, f = new THREE.Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
    // Geçişte kamera bakış yönünde ilerler: durağan fotoğraflar yürüyüş gibi görünür
    this.cam.position.copy(f).multiplyScalar(this.old ? this.fade * 9 : 0);
    if (this.cur && this.old) this.cur.position.copy(this.cam.position); else this.cur?.position.set(0, 0, 0);
    this.cam.lookAt(this.cam.position.clone().add(f));
  }
  render() { this.r.render(this.scene, this.cam); }
  dispose() { this.seq++; this.r.setAnimationLoop(null); this.ro.disconnect(); this.drop(this.cur); this.drop(this.old); this.r.dispose(); this.r.domElement.remove(); }
}
