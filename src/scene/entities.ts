import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Grave, Spirit } from '../domain/types';
import { hash } from '../domain/layout';

/** Spirit palette — mirrored in CSS custom properties (see styles.css). */
export const COLORS = {
  plant: 0x4dffa6,
  plantStem: 0x1f6b45,
  leaf: 0x2fae6a,
  stone: 0x8f88a3,
  ember: 0xff3b4e,
  ghost: 0xbfe9ff,
  dormant: 0x7d6656,
  sprout: 0x8a8f86,
  select: 0xffb347,
  soil: 0x1a1420,
  fence: 0x2a2633,
} as const;

// ---- shared geometries (built once) -------------------------------------

/** Paint a geometry with a flat vertex colour so differently coloured parts can be merged into one draw call. */
export function paint(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex);
  const n = g.attributes.position!.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.deleteAttribute('uv');
  return g;
}

/** Stem + three leaves of unit height, merged: one draw call per plant body. */
function plantBodyGeometry(): THREE.BufferGeometry {
  const parts = [paint(new THREE.CylinderGeometry(0.035, 0.05, 1, 6).translate(0, 0.5, 0), COLORS.plantStem)];
  [0.3, 0.52, 0.72].forEach((f, i) => {
    const leaf = new THREE.SphereGeometry(0.16, 8, 6).scale(1, 0.25, 0.55);
    leaf.rotateZ(i % 2 ? 0.5 : -0.5).rotateY(i * 2.1).translate(i % 2 ? -0.12 : 0.12, f, 0);
    parts.push(paint(leaf, COLORS.leaf));
  });
  return mergeGeometries(parts)!;
}

/** Headstone + grave mound, merged into one draw call. */
function tombBodyGeometry(): THREE.BufferGeometry {
  const stone = paint(new RoundedBoxGeometry(0.72, 1.0, 0.18, 3, 0.12).rotateX(-0.05).translate(0, 0.5, 0), COLORS.stone);
  const mound = paint(
    new THREE.SphereGeometry(0.42, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.3, 1.5).translate(0, 0, 0.55),
    0x2b2026,
  );
  return mergeGeometries([stone, mound])!;
}

const G = {
  plantBody: plantBodyGeometry(),
  bloom: new THREE.IcosahedronGeometry(0.14, 1),
  tombBody: tombBodyGeometry(),
  plate: new THREE.PlaneGeometry(0.5, 0.36),
  ember: new THREE.SphereGeometry(0.06, 8, 6),
  glow: new THREE.CircleGeometry(0.7, 24).rotateX(-Math.PI / 2),
  ghost: ghostGeometry(),
  eye: new THREE.SphereGeometry(0.045, 8, 6),
  dirt: new THREE.SphereGeometry(0.3, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.45, 1),
  sprout: new THREE.ConeGeometry(0.05, 0.22, 5).translate(0, 0.11, 0),
  hit: new THREE.CylinderGeometry(0.55, 0.55, 1.6, 8).translate(0, 0.8, 0),
  ring: new THREE.RingGeometry(0.5, 0.62, 32).rotateX(-Math.PI / 2),
};

function ghostGeometry(): THREE.BufferGeometry {
  // A bell-shaped sheet; the hem ripples so it reads as cloth.
  const pts: THREE.Vector2[] = [];
  const n = 14;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = 1 - t; // top → bottom
    const r = t < 0.35 ? Math.sin((t / 0.35) * Math.PI * 0.5) * 0.34 : 0.34 + (t - 0.35) * 0.18;
    pts.push(new THREE.Vector2(Math.max(r, 0.001), y * 0.95));
  }
  const geo = new THREE.LatheGeometry(pts, 24);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < 0.12) {
      const a = Math.atan2(pos.getZ(i), pos.getX(i));
      pos.setY(i, y + Math.sin(a * 6) * 0.06);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function ripTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(20,16,28,0.85)';
  ctx.font = 'bold 40px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('R.I.P', 64, 40);
  ctx.fillRect(28, 72, 72, 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// ---- shared materials ----------------------------------------------------
const M = {
  plantBody: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: 0x0b3a22, emissiveIntensity: 0.5 }),
  bloom: new THREE.MeshStandardMaterial({ color: COLORS.plant, emissive: COLORS.plant, emissiveIntensity: 1.25 }),
  // A faint cold self-glow keeps headstones readable on the moon's shadow side (no per-grave lights).
  tombBody: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.05, emissive: 0x2a2236, emissiveIntensity: 1 }),
  plate: new THREE.MeshBasicMaterial({ map: ripTexture(), transparent: true, depthWrite: false }),
  ember: new THREE.MeshBasicMaterial({ color: COLORS.ember }),
  // A soft additive pool of red light on the ground: looks like a point light, costs no lighting.
  glow: new THREE.MeshBasicMaterial({
    map: glowTexture(),
    color: COLORS.ember,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
  eye: new THREE.MeshBasicMaterial({ color: 0x07060a }),
  dirt: new THREE.MeshStandardMaterial({ color: COLORS.dormant, emissive: 0x2a1f18, roughness: 1 }),
  sprout: new THREE.MeshStandardMaterial({ color: COLORS.sprout, roughness: 0.9 }),
  hit: new THREE.MeshBasicMaterial({ visible: false }),
  hover: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }),
  select: new THREE.MeshBasicMaterial({ color: COLORS.select, transparent: true, opacity: 0.9, depthWrite: false }),
};

export { G as SHARED_GEOMETRY, M as SHARED_MATERIALS };

export interface FormHandle {
  spirit: Spirit;
  root: THREE.Group;
  /** Per-frame animation; t = elapsed seconds. */
  tick(t: number, reducedMotion: boolean): void;
  dispose(): void;
}

function vigor(g: Grave): number {
  // Slow tests droop: map log(duration) to 0.75..1.25 (fast = taller).
  const ms = Math.max(1, g.latest.durationMs);
  const v = 1.25 - Math.min(0.5, Math.log10(ms) / 8);
  return v;
}

export function createForm(g: Grave, field?: PlantField): FormHandle {
  const root = new THREE.Group();
  const phase = (hash(g.id) % 1000) / 159;
  switch (g.spirit) {
    case 'plant': {
      // Plants are drawn by the shared instanced PlantField; this group is just their transform anchor.
      const slot: PlantSlot = { root, h: 0.9 * vigor(g), phase, index: -1 };
      field?.add(slot);
      return {
        spirit: 'plant',
        root,
        tick() {},
        dispose() {
          field?.remove(slot);
        },
      };
    }
    case 'tombstone': {
      const stone = new THREE.Mesh(G.tombBody, M.tombBody);
      stone.castShadow = true;
      stone.rotation.z = ((hash(g.id) % 100) / 100 - 0.5) * 0.16;
      const plate = new THREE.Mesh(G.plate, M.plate);
      plate.position.set(0, 0.6, 0.12);
      plate.rotation.x = -0.05;
      stone.add(plate);
      const ember = new THREE.Mesh(G.ember, M.ember);
      ember.position.set(0, 0.08, 0.3);
      const glow = new THREE.Mesh(G.glow, M.glow);
      glow.position.set(0, 0.06, 0.4); // just above the plot bed (top at y = 0.04)
      root.add(stone, ember, glow);
      return {
        spirit: 'tombstone',
        root,
        tick(t, rm) {
          const pulse = rm ? 1 : 0.65 + Math.sin(t * 2.2 + phase) * 0.35;
          ember.scale.setScalar(0.8 + pulse * 0.4);
          glow.scale.setScalar(0.75 + pulse * 0.35);
        },
        dispose() {},
      };
    }
    case 'ghost': {
      const mat = new THREE.MeshStandardMaterial({
        color: COLORS.ghost,
        emissive: COLORS.ghost,
        emissiveIntensity: 0.9,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const body = new THREE.Mesh(G.ghost, mat);
      const eyeL = new THREE.Mesh(G.eye, M.eye);
      const eyeR = new THREE.Mesh(G.eye, M.eye);
      eyeL.position.set(-0.1, 0.72, 0.29);
      eyeR.position.set(0.1, 0.72, 0.29);
      const spook = new THREE.Group();
      spook.add(body, eyeL, eyeR);
      root.add(spook);
      // Flakier tests flicker harder.
      const severity = Math.min(1, Math.max(0.35, g.flakiness * 1.4 + (g.latest.retries > 0 ? 0.3 : 0)));
      let nextGlitch = 0;
      let glitchUntil = 0;
      return {
        spirit: 'ghost',
        root,
        tick(t, rm) {
          spook.position.y = 0.35 + (rm ? 0 : Math.sin(t * 1.6 + phase) * 0.14);
          spook.rotation.y = rm ? 0 : Math.sin(t * 0.7 + phase) * 0.5;
          if (rm) {
            mat.opacity = 0.7;
            return;
          }
          if (t > nextGlitch) {
            glitchUntil = t + 0.05 + Math.random() * 0.15 * severity;
            nextGlitch = t + 0.4 + Math.random() * (3.2 - 2.4 * severity);
          }
          const flicker = t < glitchUntil ? 0.05 + Math.random() * 0.2 : 0.55 + Math.sin(t * 9 + phase) * 0.12;
          mat.opacity = flicker;
          mat.emissiveIntensity = 0.5 + flicker;
        },
        dispose() {
          mat.dispose();
        },
      };
    }
    case 'dormant': {
      const dirt = new THREE.Mesh(G.dirt, M.dirt);
      const sprout = new THREE.Mesh(G.sprout, M.sprout);
      sprout.position.y = 0.1;
      sprout.rotation.z = 0.25;
      root.add(dirt, sprout);
      return { spirit: 'dormant', root, tick() {}, dispose() {} };
    }
  }
}

interface PlantSlot {
  root: THREE.Object3D;
  h: number;
  phase: number;
  index: number;
}

/**
 * Every plant in the yard, drawn with two InstancedMeshes (body + bloom) — two draw calls
 * whether there are 50 tests or 5 000. Each plant still has an ordinary Group in the scene
 * graph, so GSAP tweens (rise, wilt, filter) work unchanged; the field copies those
 * world transforms into instance matrices every frame and adds the sway.
 */
export class PlantField {
  readonly object = new THREE.Group();
  private body!: THREE.InstancedMesh;
  private bloom!: THREE.InstancedMesh;
  private slots: (PlantSlot | null)[] = [];
  private free: number[] = [];
  private capacity = 0;
  private m = new THREE.Matrix4();
  private local = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private zero = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(initial = 256) {
    this.grow(initial);
  }

  private grow(capacity: number) {
    const old = this.body ? [this.body, this.bloom] : [];
    this.body = new THREE.InstancedMesh(G.plantBody, M.plantBody, capacity);
    this.bloom = new THREE.InstancedMesh(G.bloom, M.bloom, capacity);
    for (const mesh of [this.body, this.bloom]) {
      mesh.frustumCulled = false; // instances move every frame; bounds would be stale
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count = 0;
    }
    for (const mesh of old) {
      this.object.remove(mesh);
      mesh.dispose();
    }
    this.object.add(this.body, this.bloom);
    this.capacity = capacity;
  }

  add(slot: PlantSlot) {
    const index = this.free.pop() ?? this.slots.length;
    if (index >= this.capacity) this.grow(this.capacity * 2);
    slot.index = index;
    this.slots[index] = slot;
  }

  remove(slot: PlantSlot) {
    if (slot.index < 0 || this.slots[slot.index] !== slot) return;
    this.slots[slot.index] = null;
    this.free.push(slot.index);
    slot.index = -1;
  }

  update(t: number, reducedMotion: boolean) {
    const n = this.slots.length;
    for (let i = 0; i < n; i++) {
      const slot = this.slots[i];
      if (!slot || !isShown(slot.root)) {
        this.body.setMatrixAt(i, this.zero);
        this.bloom.setMatrixAt(i, this.zero);
        continue;
      }
      const sz = reducedMotion ? 0 : Math.sin(t * 1.3 + slot.phase) * 0.06;
      const sx = reducedMotion ? 0 : Math.cos(t * 0.9 + slot.phase) * 0.04;
      // base = world transform of the anchor × sway
      this.m.copy(slot.root.matrixWorld).multiply(this.local.makeRotationFromEuler(this.e.set(sx, 0, sz)));
      // body: rotate by phase, stretch to height
      this.q.setFromEuler(this.e.set(0, slot.phase, 0));
      this.local.compose(this.v.set(0, 0, 0), this.q, this.s.set(1, slot.h, 1));
      this.body.setMatrixAt(i, this.local.premultiply(this.m));
      // bloom: on top of the stem, slowly spinning
      this.q.setFromEuler(this.e.set(0, reducedMotion ? slot.phase : t * 0.6 + slot.phase, 0));
      this.local.compose(this.v.set(0, slot.h + 0.06, 0), this.q, this.s.set(1, 1, 1));
      this.bloom.setMatrixAt(i, this.local.premultiply(this.m));
    }
    this.body.count = this.bloom.count = n;
    this.body.instanceMatrix.needsUpdate = true;
    this.bloom.instanceMatrix.needsUpdate = true;
  }
}

/** True if the object and all its ancestors are visible. */
function isShown(o: THREE.Object3D | null): boolean {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** Canvas-texture sprite used for plot signposts. */
export function textSprite(text: string, opts: { color?: string; size?: number } = {}): THREE.Sprite {
  const size = opts.size ?? 28;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  ctx.font = `600 ${size}px "IBM Plex Mono", ui-monospace, monospace`;
  const w = Math.ceil(ctx.measureText(text).width) + 28;
  c.width = w;
  c.height = size + 22;
  ctx.font = `600 ${size}px "IBM Plex Mono", ui-monospace, monospace`;
  ctx.fillStyle = 'rgba(12,9,18,0.72)';
  ctx.beginPath();
  ctx.roundRect(0, 0, c.width, c.height, 10);
  ctx.fill();
  ctx.fillStyle = opts.color ?? '#d8cfe8';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 14, c.height / 2 + 1);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  const scale = 0.0072;
  spr.scale.set(c.width * scale, c.height * scale, 1);
  return spr;
}
