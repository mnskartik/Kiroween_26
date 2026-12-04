import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import gsap from 'gsap';
import type { Grave } from '../domain/types';
import { layoutGraves, type Layout } from '../domain/layout';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLORS, createForm, paint, PlantField, SHARED_GEOMETRY as G, SHARED_MATERIALS as M, textSprite, type FormHandle } from './entities';

interface Plot3D {
  group: THREE.Group;
  file: string;
  label: THREE.Sprite;
}

interface Entity {
  grave: Grave;
  /** Positioned in the yard; tweened when layout shifts. */
  anchor: THREE.Group;
  form: FormHandle;
  hit: THREE.Mesh;
  shown: boolean;
}

export interface CryptOptions {
  canvas: HTMLCanvasElement;
  reducedMotion: boolean;
  lowPower: boolean;
  /** Pin full quality (no adaptive downgrades) — e.g. `?hq` for recording videos. */
  fixedQuality?: boolean;
  onHover(grave: Grave | null, clientX: number, clientY: number): void;
  onSelect(grave: Grave | null): void;
  onContextLost?(): void;
}

/** The haunted graveyard: owns the renderer, scene, camera and every grave entity. */
export class Crypt {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private controls: OrbitControls;
  private timer = new THREE.Timer();
  private lastGraves: readonly Grave[] = [];
  private portrait = false;
  private entities = new Map<string, Entity>();
  private plots: Plot3D[] = [];
  private plotSignature = '';
  private plotMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.2 });
  private pendingPointer: { x: number; y: number } | null = null;
  private yard = new THREE.Group();
  private plants = new PlantField();
  private plotLayer = new THREE.Group();
  private moon!: THREE.Mesh;
  private moonLight!: THREE.DirectionalLight;
  private fireflies!: THREE.Points;
  private hoverRing = new THREE.Mesh(G.ring, M.hover);
  private selectRing = new THREE.Mesh(G.ring, M.select);
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private layout: Layout | null = null;
  private hovered: Entity | null = null;
  private selected: Entity | null = null;
  private visibleFilter: (g: Grave) => boolean = () => true;
  private running = true;
  private frame = 0;
  private downAt = { x: 0, y: 0, t: 0 };
  private firstLoad = true;
  /** Adaptive quality: rolling frame stats, evaluated every 2 s. */
  private perf = { frames: 0, since: 0, pixelRatio: 1, settled: false, bad: 0 };
  private hemi!: THREE.HemisphereLight;

  constructor(private opts: CryptOptions) {
    const { canvas, lowPower } = opts;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, powerPreference: 'high-performance' });
    const small = matchMedia('(max-width: 820px)').matches;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, lowPower ? 1.25 : small ? 1.6 : 2));
    this.perf.pixelRatio = this.renderer.getPixelRatio();
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.info.autoReset = false; // count whole frames (all composer passes) for ?debug
    this.renderer.shadowMap.enabled = !lowPower;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
    this.camera.position.set(0, 26, 34);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI / 2.15;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 120;
    this.controls.screenSpacePanning = false;

    this.buildWorld();
    this.scene.add(this.yard, this.plants.object, this.plotLayer, this.hoverRing, this.selectRing);
    this.hoverRing.visible = false;
    this.selectRing.visible = false;
    this.hoverRing.position.y = this.selectRing.position.y = 0.02;

    if (lowPower) this.useFlatLook();
    else {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.6, 0.45, 0.7);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }

    // `?debug` exposes render stats in the console: __crypt.stats()
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { __crypt: this });
    this.bindPointer(canvas);
    canvas.addEventListener('webglcontextlost', (ev) => {
      ev.preventDefault();
      this.running = false;
      opts.onContextLost?.();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.running = !document.hidden;
      this.loop();
    });
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement ?? canvas);
    this.resize();
    document.addEventListener('visibilitychange', () => {
      this.running = !document.hidden;
      this.perf.since = 0; // don't count time spent in a background tab (restarts the warm-up)
      this.perf.frames = 0;
      if (this.running) this.loop();
    });
    this.loop();
  }

  // ---------------------------------------------------------------- world
  private buildWorld() {
    const s = this.scene;
    s.background = new THREE.Color(0x07060c);
    s.fog = new THREE.FogExp2(0x0d0a16, 0.018);

    this.hemi = new THREE.HemisphereLight(0x6a58a0, 0x0a0710, 0.75);
    s.add(this.hemi);
    this.moonLight = new THREE.DirectionalLight(0xcfd8ff, 1.3);
    this.moonLight.position.set(-30, 40, -25);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(2048, 2048);
    const sc = this.moonLight.shadow.camera;
    sc.left = sc.bottom = -45;
    sc.right = sc.top = 45;
    sc.far = 140;
    s.add(this.moonLight);

    const moonMat = new THREE.MeshBasicMaterial({ color: 0xf3eedd });
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 16), moonMat);
    this.moon.position.set(-70, 55, -110);
    s.add(this.moon);

    // Ground: gently undulating soil.
    const groundGeo = new THREE.PlaneGeometry(320, 320, 96, 96).rotateX(-Math.PI / 2);
    const p = groundGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      const d = Math.hypot(x, z);
      const lift = d > 40 ? (d - 40) * 0.06 : 0;
      p.setY(i, Math.sin(x * 0.15) * Math.cos(z * 0.13) * 0.25 + lift - 0.05);
    }
    groundGeo.computeVertexNormals();
    const ground = new THREE.Mesh(
      groundGeo,
      new THREE.MeshStandardMaterial({ color: 0x15111c, roughness: 1 }),
    );
    ground.receiveShadow = true;
    s.add(ground);

    // Dead trees on the horizon.
    const bark = new THREE.MeshStandardMaterial({ color: 0x0b0910, roughness: 1 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.3;
      const r = 58 + (i % 3) * 9;
      s.add(deadTree(bark, Math.cos(a) * r, Math.sin(a) * r, 5 + (i % 4) * 1.6, i));
    }

    // Fireflies (count is refreshed with the plant population).
    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
    this.fireflies = new THREE.Points(
      fGeo,
      new THREE.PointsMaterial({ color: 0xd8ff8a, size: 0.09, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    s.add(this.fireflies);
  }

  // ---------------------------------------------------------------- data → scene
  /** Reconcile the yard with a new set of graves, animating every change. */
  setGraves(graves: readonly Grave[]) {
    const rm = this.opts.reducedMotion;
    this.lastGraves = graves;
    const layout = layoutGraves(graves, this.camera.aspect);
    this.layout = layout;
    const next = new Set(graves.map((g) => g.id));
    let stagger = 0;
    const step = Math.min(0.02, 1.2 / Math.max(1, graves.length));

    // Exhume graves that no longer exist.
    for (const [id, e] of this.entities) {
      if (next.has(id)) continue;
      this.entities.delete(id);
      if (this.hovered === e) {
        this.hovered = null;
        this.hoverRing.visible = false;
      }
      if (this.selected === e) this.select(null);
      gsap.to(e.anchor.position, {
        y: -1.4,
        duration: rm ? 0 : 0.6,
        ease: 'power2.in',
        onComplete: () => this.destroy(e),
      });
    }

    for (const g of graves) {
      const place = layout.placements.get(g.id)!;
      let e = this.entities.get(g.id);
      if (!e) {
        const anchor = new THREE.Group();
        anchor.position.set(place.x, this.firstLoad ? -1.5 : -1.5, place.z);
        anchor.rotation.y = place.rotation;
        const hit = new THREE.Mesh(G.hit, M.hit);
        anchor.add(hit);
        const form = createForm(g, this.plants);
        anchor.add(form.root);
        e = { grave: g, anchor, form, hit, shown: true };
        hit.userData.entity = e;
        this.entities.set(g.id, e);
        this.yard.add(anchor);
        gsap.to(anchor.position, {
          y: 0,
          duration: rm ? 0 : 0.9,
          delay: rm ? 0 : (stagger += step),
          ease: 'back.out(1.6)',
        });
        form.root.scale.setScalar(0.01);
        gsap.to(form.root.scale, { x: 1, y: 1, z: 1, duration: rm ? 0 : 0.9, delay: rm ? 0 : stagger, ease: 'back.out(1.8)' });
      } else {
        const changed = e.grave.spirit !== g.spirit || e.grave.flakiness !== g.flakiness;
        e.grave = g;
        gsap.to(e.anchor.position, { x: place.x, z: place.z, duration: rm ? 0 : 0.8, ease: 'power3.inOut' });
        if (changed) this.morph(e, (stagger += step * 2));
      }
    }

    this.rebuildPlots(layout);
    this.refreshFireflies(graves, layout);
    this.applyFilter();
    this.updateMoon(graves);
    if (this.firstLoad) {
      this.firstLoad = false;
      this.frameAll(rm ? 0 : 2.4, true);
    }
    if (this.selected) this.placeRing(this.selectRing, this.selected);
  }

  /** Transition a grave from one spirit to another: the old form dies, the new one rises. */
  private morph(e: Entity, delay: number) {
    const rm = this.opts.reducedMotion;
    const old = e.form;
    const form = createForm(e.grave, this.plants);
    e.form = form;
    e.anchor.add(form.root);
    const d = rm ? 0 : 0.55;
    const tl = gsap.timeline({ delay: rm ? 0 : delay });
    if (old.spirit === 'plant' && form.spirit === 'tombstone') {
      // Wilt: the plant droops and withers into the soil.
      tl.to(old.root.rotation, { z: 1.2, duration: d, ease: 'power2.in' }, 0);
    }
    if (old.spirit === 'ghost') {
      // Ghosts drift upward as they are exorcised.
      tl.to(old.root.position, { y: 2.5, duration: d * 1.4, ease: 'power1.in' }, 0);
    }
    tl.to(old.root.scale, { x: 0.01, y: 0.01, z: 0.01, duration: d, ease: 'power2.in' }, 0);
    tl.call(() => {
      e.anchor.remove(old.root);
      old.dispose();
    });
    form.root.scale.setScalar(0.01);
    if (form.spirit === 'tombstone') form.root.position.y = -1;
    tl.to(form.root.position, { y: 0, duration: d * 1.2, ease: 'power3.out' }, d * 0.6);
    tl.to(form.root.scale, { x: 1, y: 1, z: 1, duration: d * 1.4, ease: 'elastic.out(1, 0.6)' }, d * 0.6);
    if (form.spirit === 'tombstone' && !rm) this.dustBurst(e.anchor.position, d * 0.6 + (rm ? 0 : delay));
  }

  private dustBurst(at: THREE.Vector3, delay: number) {
    const n = 24;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0x9a8f7a, size: 0.12, transparent: true, opacity: 0, depthWrite: false });
    const pts = new THREE.Points(geo, mat);
    pts.position.set(at.x, 0.1, at.z);
    this.scene.add(pts);
    const dirs = Array.from({ length: n }, () => new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5));
    const state = { t: 0 };
    gsap.to(mat, { opacity: 0.8, duration: 0.1, delay });
    gsap.to(state, {
      t: 1,
      duration: 1.1,
      delay,
      ease: 'power2.out',
      onUpdate: () => {
        dirs.forEach((d, i) => pos.set([d.x * state.t * 1.6, d.y * state.t * 1.2, d.z * state.t * 1.6], i * 3));
        geo.attributes.position!.needsUpdate = true;
        mat.opacity = 0.8 * (1 - state.t);
      },
      onComplete: () => {
        this.scene.remove(pts);
        geo.dispose();
        mat.dispose();
      },
    });
  }

  private destroy(e: Entity) {
    this.yard.remove(e.anchor);
    e.form.dispose();
  }

  private rebuildPlots(layout: Layout) {
    // Scrubbing runs rarely changes the plots; skip the rebuild when nothing moved.
    const signature = layout.plots.map((p) => `${p.file}|${p.count}|${p.x.toFixed(2)}|${p.z.toFixed(2)}`).join('\n');
    if (signature === this.plotSignature) return;
    this.plotSignature = signature;
    for (const p of this.plots) {
      this.plotLayer.remove(p.group);
      p.group.traverse((o) => {
        if (o instanceof THREE.Sprite) {
          o.material.map?.dispose();
          o.material.dispose();
        } else if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
        }
      });
    }
    this.plots = [];
    for (const p of layout.plots) {
      const group = new THREE.Group();
      const pad = 0.35;
      const w = p.width + pad * 2;
      const d = p.depth + pad * 2;
      const cx = p.x + p.width / 2;
      const cz = p.z + p.depth / 2;
      // Bed, rails and posts merged into one vertex-coloured mesh: one draw call per plot.
      const parts: THREE.BufferGeometry[] = [paint(new THREE.BoxGeometry(w, 0.08, d).translate(cx, 0, cz), COLORS.soil)];
      const rails: [number, number, number, number][] = [
        [w, 0.04, cx, p.z - pad],
        [w, 0.04, cx, p.z + p.depth + pad],
        [0.04, d, p.x - pad, cz],
        [0.04, d, p.x + p.width + pad, cz],
      ];
      for (const [rw, rd, x, z] of rails) parts.push(paint(new THREE.BoxGeometry(rw, 0.04, rd).translate(x, 0.32, z), COLORS.fence));
      for (const [x, z] of [
        [p.x - pad, p.z - pad],
        [p.x + p.width + pad, p.z - pad],
        [p.x - pad, p.z + p.depth + pad],
        [p.x + p.width + pad, p.z + p.depth + pad],
      ] as const) {
        parts.push(paint(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 6).translate(x, 0.25, z), COLORS.fence));
      }
      const plot = new THREE.Mesh(mergeGeometries(parts)!, this.plotMaterial);
      for (const g of parts) g.dispose();
      plot.receiveShadow = true;
      group.add(plot);
      const name = p.file.length > 34 ? '…' + p.file.slice(-33) : p.file;
      const label = textSprite(`${name}  (${p.count})`);
      label.position.set(p.x + p.width / 2, 0.75, p.z - pad - 0.1);
      group.add(label);
      this.plotLayer.add(group);
      this.plots.push({ group, file: p.file, label });
    }
  }

  private refreshFireflies(graves: readonly Grave[], layout: Layout) {
    // Use the layout (final positions), not anchors that may still be mid-tween.
    const plants = graves.filter((g) => g.spirit === 'plant').map((g) => layout.placements.get(g.id)!);
    const n = Math.min(400, plants.length * 2);
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const p = plants[i % plants.length]!;
      arr.set([p.x + (Math.random() - 0.5) * 3, 0.6 + Math.random() * 2, p.z + (Math.random() - 0.5) * 3], i * 3);
    }
    this.fireflies.geometry.dispose();
    this.fireflies.geometry = new THREE.BufferGeometry();
    this.fireflies.geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    this.fireflies.userData.base = arr.slice();
  }

  /** The moon reflects suite health: full and pale when green, a blood moon when failing. */
  private updateMoon(graves: readonly Grave[]) {
    const decided = graves.filter((g) => g.latest.outcome !== 'skipped');
    const rate = decided.length ? decided.filter((g) => g.latest.outcome === 'passed').length / decided.length : 1;
    const healthy = new THREE.Color(0xf3eedd);
    const blood = new THREE.Color(0xff3344);
    const target = healthy.clone().lerp(blood, Math.min(1, Math.max(0, (0.98 - rate) / 0.25)));
    const mat = this.moon.material as THREE.MeshBasicMaterial;
    gsap.to(mat.color, { r: target.r, g: target.g, b: target.b, duration: this.opts.reducedMotion ? 0 : 1.5 });
    gsap.to(this.moonLight.color, { r: target.r * 0.85 + 0.1, g: target.g * 0.85 + 0.1, b: target.b * 0.9 + 0.1, duration: this.opts.reducedMotion ? 0 : 1.5 });
  }

  // ---------------------------------------------------------------- filtering & selection
  setFilter(fn: (g: Grave) => boolean) {
    this.visibleFilter = fn;
    this.applyFilter();
  }

  private applyFilter() {
    const rm = this.opts.reducedMotion;
    for (const e of this.entities.values()) {
      const show = this.visibleFilter(e.grave);
      if (show === e.shown) continue;
      e.shown = show;
      if (show) e.anchor.visible = true;
      gsap.to(e.anchor.scale, {
        x: show ? 1 : 0.001,
        y: show ? 1 : 0.001,
        z: show ? 1 : 0.001,
        duration: rm ? 0 : 0.35,
        ease: show ? 'back.out(2)' : 'power2.in',
        onComplete: () => {
          if (!show) e.anchor.visible = false;
        },
      });
    }
  }

  focus(id: string | null) {
    const e = id ? this.entities.get(id) ?? null : null;
    this.select(e);
    if (e) this.flyTo(e.anchor.position);
  }

  private select(e: Entity | null) {
    this.selected = e;
    this.selectRing.visible = !!e;
    if (e) this.placeRing(this.selectRing, e);
    this.opts.onSelect(e?.grave ?? null);
  }

  private placeRing(ring: THREE.Mesh, e: Entity) {
    ring.position.x = e.anchor.position.x;
    ring.position.z = e.anchor.position.z;
  }

  flyTo(target: THREE.Vector3, distance = 9) {
    const rm = this.opts.reducedMotion;
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    dir.y = Math.max(dir.y, 0.45);
    dir.normalize();
    const camPos = target.clone().add(dir.multiplyScalar(distance));
    gsap.to(this.controls.target, { x: target.x, y: 0.6, z: target.z, duration: rm ? 0 : 1.2, ease: 'power3.inOut' });
    gsap.to(this.camera.position, { x: camPos.x, y: camPos.y, z: camPos.z, duration: rm ? 0 : 1.2, ease: 'power3.inOut' });
  }

  frameAll(duration = 1.4, swoop = false) {
    const hw = this.layout?.halfWidth ?? 10;
    const hd = this.layout?.halfDepth ?? 10;
    const tanV = Math.tan((this.camera.fov * Math.PI) / 360);
    // Fit width horizontally and (foreshortened) depth vertically, with margin for the HUD.
    const dist = Math.max((hw * 1.3) / (tanV * this.camera.aspect), (hd * 1.25) / tanV, 14);
    const dest = new THREE.Vector3(0, dist * 0.68, dist * 0.74);
    if (swoop) this.camera.position.set(dest.x - dist * 0.6, dest.y * 2.2, dest.z * 1.6);
    gsap.to(this.controls.target, { x: 0, y: 0, z: 0, duration, ease: 'power2.inOut' });
    gsap.to(this.camera.position, { x: dest.x, y: dest.y, z: dest.z, duration, ease: swoop ? 'power3.out' : 'power2.inOut' });
  }

  // ---------------------------------------------------------------- input
  private bindPointer(canvas: HTMLCanvasElement) {
    const pick = (cx: number, cy: number): Entity | null => {
      const rect = canvas.getBoundingClientRect();
      this.pointer.set(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = [...this.entities.values()].filter((e) => e.shown).map((e) => e.hit);
      const first = this.raycaster.intersectObjects(hits, false)[0];
      return (first?.object.userData.entity as Entity | undefined) ?? null;
    };
    const hover = (x: number, y: number) => {
      const e = pick(x, y);
      if (e !== this.hovered) {
        this.hovered = e;
        this.hoverRing.visible = !!e;
        if (e) this.placeRing(this.hoverRing, e);
        canvas.style.cursor = e ? 'pointer' : '';
      }
      this.opts.onHover(e?.grave ?? null, x, y);
    };
    // Raycast at most once per animation frame, however fast the mouse moves.
    canvas.addEventListener('pointermove', (ev) => {
      if (ev.pointerType !== 'mouse') return;
      const first = !this.pendingPointer;
      this.pendingPointer = { x: ev.clientX, y: ev.clientY };
      if (first) {
        requestAnimationFrame(() => {
          const p = this.pendingPointer;
          this.pendingPointer = null;
          if (p) hover(p.x, p.y);
        });
      }
    });
    canvas.addEventListener('pointerleave', () => {
      this.pendingPointer = null;
      this.hovered = null;
      this.hoverRing.visible = false;
      this.opts.onHover(null, 0, 0);
    });
    canvas.addEventListener('pointerdown', (ev) => {
      this.downAt = { x: ev.clientX, y: ev.clientY, t: performance.now() };
    });
    canvas.addEventListener('pointerup', (ev) => {
      // Treat as a click only if the pointer barely moved (so orbit-drags don't select).
      const moved = Math.hypot(ev.clientX - this.downAt.x, ev.clientY - this.downAt.y);
      if (moved > 8 || performance.now() - this.downAt.t > 600) return;
      const e = pick(ev.clientX, ev.clientY);
      this.select(e);
      if (e) this.flyTo(e.anchor.position);
    });
  }

  private resize() {
    const parent = this.renderer.domElement.parentElement;
    const w = parent?.clientWidth ?? window.innerWidth;
    const h = parent?.clientHeight ?? window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.bloom?.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    const portrait = this.camera.aspect < 1;
    if (portrait !== this.portrait) {
      this.portrait = portrait;
      if (this.lastGraves.length) {
        this.setGraves(this.lastGraves);
        this.frameAll(this.opts.reducedMotion ? 0 : 1);
      }
    }
  }

  // ---------------------------------------------------------------- loop
  private loop = () => {
    if (!this.running) return;
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.loop);
    this.renderer.info.reset();
    this.timer.update();
    const t = this.timer.getElapsed();
    const rm = this.opts.reducedMotion;
    this.controls.update();
    const dist = this.camera.position.distanceTo(this.controls.target);
    (this.scene.fog as THREE.FogExp2).density = Math.min(0.03, Math.max(0.005, 0.55 / dist));
    for (const p of this.plots) {
      const label = p.label;
      const d = this.camera.position.distanceTo(label.position);
      label.material.opacity = Math.min(1, Math.max(0.12, (d - 4) / 8));
    }
    for (const e of this.entities.values()) if (e.shown) e.form.tick(t, rm);
    // Morphs keep dying forms around briefly; matrixWorld must be fresh before instancing reads it.
    this.yard.updateMatrixWorld();
    this.plants.update(t, rm);
    if (this.selected) this.placeRing(this.selectRing, this.selected);
    const sel = this.selectRing.material as THREE.MeshBasicMaterial;
    sel.opacity = rm ? 0.9 : 0.6 + Math.sin(t * 4) * 0.3;
    if (!rm) {
      const base = this.fireflies.userData.base as Float32Array | undefined;
      const pos = this.fireflies.geometry.attributes.position as THREE.BufferAttribute | undefined;
      if (base && pos && pos.count) {
        for (let i = 0; i < pos.count; i++) {
          pos.setXYZ(
            i,
            base[i * 3]! + Math.sin(t * 0.5 + i) * 0.4,
            base[i * 3 + 1]! + Math.sin(t * 0.8 + i * 1.7) * 0.3,
            base[i * 3 + 2]! + Math.cos(t * 0.4 + i) * 0.4,
          );
        }
        pos.needsUpdate = true;
      }
      (this.fireflies.material as THREE.PointsMaterial).opacity = 0.55 + Math.sin(t * 3) * 0.35;
    }
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
    this.adaptQuality();
  };

  /**
   * Dynamic resolution: if the device can't hold ~30 fps, step the pixel ratio down,
   * then drop bloom and shadows. Never steps back up (avoids oscillation).
   */
  private adaptQuality() {
    if (this.perf.settled || this.opts.fixedQuality) return;
    const now = performance.now();
    // Skip the first 3 s (intro tweens, shader compilation, font loading) before judging.
    if (!this.perf.since) this.perf.since = now + 3000;
    if (now < this.perf.since) return;
    this.perf.frames++;
    const elapsed = now - this.perf.since;
    if (elapsed < 2000) return;
    const fps = (this.perf.frames * 1000) / elapsed;
    this.perf.frames = 0;
    this.perf.since = now;
    // Only act after two slow windows in a row, so a one-off hitch doesn't cost quality.
    this.perf.bad = fps < 30 ? this.perf.bad + 1 : 0;
    if (this.perf.bad < 2) return;
    this.perf.bad = 0;
    if (this.perf.pixelRatio > 1) {
      this.perf.pixelRatio = Math.max(1, this.perf.pixelRatio - 0.35);
      this.renderer.setPixelRatio(this.perf.pixelRatio);
      this.composer?.setPixelRatio(this.perf.pixelRatio);
      this.resize();
    } else if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bloom = null;
      this.useFlatLook();
    } else if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.enabled = false;
      this.moonLight.castShadow = false;
    } else {
      this.perf.settled = true;
    }
  }

  /** Without bloom, glow must come from colour alone: keep emissives saturated and lift the ambient light. */
  private useFlatLook() {
    this.hemi.intensity = 1.25;
    M.bloom.emissiveIntensity = 0.75;
    M.tombBody.emissive.setHex(0x3a3048);
  }

  /** Render diagnostics (draw calls, triangles, quality level) for `?debug`. */
  stats() {
    const { calls, triangles } = this.renderer.info.render;
    return {
      calls,
      triangles,
      graves: this.entities.size,
      pixelRatio: this.renderer.getPixelRatio(),
      bloom: !!this.composer,
      shadows: this.renderer.shadowMap.enabled,
    };
  }

  setReducedMotion(v: boolean) {
    this.opts.reducedMotion = v;
  }
}

function deadTree(mat: THREE.Material, x: number, z: number, h: number, seed: number): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.4, h, 5).translate(0, h / 2, 0), mat);
  g.add(trunk);
  for (let i = 0; i < 4; i++) {
    const len = h * (0.35 + ((seed * 7 + i * 13) % 10) / 30);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.12, len, 4).translate(0, len / 2, 0), mat);
    b.position.y = h * (0.45 + i * 0.13);
    b.rotation.z = (i % 2 ? 1 : -1) * (0.7 + i * 0.1);
    b.rotation.y = seed + i * 1.7;
    g.add(b);
  }
  g.position.set(x, 0, z);
  return g;
}
