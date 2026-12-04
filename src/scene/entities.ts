import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Grave, Spirit } from '../domain/types';
import { hash } from '../domain/layout';

/** Spirit palette — mirrored in CSS custom properties (see styles.css). */
export const COLORS = {
  plant: 0x4dffa6,
  plantStem: 0x1f6b45,
  leaf: 0x2fae6a,
  stone: 0x6f6a7d,
  ember: 0xff3b4e,
  ghost: 0xbfe9ff,
  dormant: 0x4a3b33,
  sprout: 0x8a8f86,
  select: 0xffb347,
  soil: 0x1a1420,
  fence: 0x2a2633,
} as const;

// ---- shared geometries (built once) -------------------------------------
const G = {
  stem: new THREE.CylinderGeometry(0.035, 0.05, 1, 6).translate(0, 0.5, 0),
  leaf: new THREE.SphereGeometry(0.16, 8, 6).scale(1, 0.25, 0.55),
  bloom: new THREE.IcosahedronGeometry(0.14, 1),
  tomb: new RoundedBoxGeometry(0.72, 1.0, 0.18, 3, 0.12).translate(0, 0.5, 0),
  mound: new THREE.SphereGeometry(0.42, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.3, 1.5),
  plate: new THREE.PlaneGeometry(0.5, 0.36),
  ember: new THREE.SphereGeometry(0.06, 8, 6),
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

// ---- shared materials ----------------------------------------------------
const M = {
  stem: new THREE.MeshStandardMaterial({ color: COLORS.plantStem, roughness: 0.8 }),
  leaf: new THREE.MeshStandardMaterial({ color: COLORS.leaf, roughness: 0.6, emissive: 0x0b3a22, emissiveIntensity: 0.6 }),
  bloom: new THREE.MeshStandardMaterial({ color: COLORS.plant, emissive: COLORS.plant, emissiveIntensity: 1.25 }),
  stone: new THREE.MeshStandardMaterial({ color: COLORS.stone, roughness: 0.95, metalness: 0.05 }),
  grave: new THREE.MeshStandardMaterial({ color: 0x2b2026, roughness: 1 }),
  plate: new THREE.MeshBasicMaterial({ map: ripTexture(), transparent: true, depthWrite: false }),
  ember: new THREE.MeshBasicMaterial({ color: COLORS.ember }),
  eye: new THREE.MeshBasicMaterial({ color: 0x07060a }),
  dirt: new THREE.MeshStandardMaterial({ color: COLORS.dormant, roughness: 1 }),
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

export function createForm(g: Grave): FormHandle {
  const root = new THREE.Group();
  const phase = (hash(g.id) % 1000) / 159;
  switch (g.spirit) {
    case 'plant': {
      const h = 0.9 * vigor(g);
      const stem = new THREE.Mesh(G.stem, M.stem);
      stem.scale.y = h;
      const bloom = new THREE.Mesh(G.bloom, M.bloom);
      bloom.position.y = h + 0.06;
      const leaves = [0.3, 0.52, 0.72].map((f, i) => {
        const leaf = new THREE.Mesh(G.leaf, M.leaf);
        leaf.position.set(i % 2 ? -0.12 : 0.12, h * f, 0);
        leaf.rotation.set(0, (i * 2.1 + phase) % (Math.PI * 2), i % 2 ? 0.5 : -0.5);
        return leaf;
      });
      const sway = new THREE.Group();
      sway.add(stem, bloom, ...leaves);
      root.add(sway);
      return {
        spirit: 'plant',
        root,
        tick(t, rm) {
          if (rm) return;
          sway.rotation.z = Math.sin(t * 1.3 + phase) * 0.06;
          sway.rotation.x = Math.cos(t * 0.9 + phase) * 0.04;
          bloom.rotation.y = t * 0.6 + phase;
        },
        dispose() {},
      };
    }
    case 'tombstone': {
      const stone = new THREE.Mesh(G.tomb, M.stone);
      stone.castShadow = true;
      stone.rotation.z = ((hash(g.id) % 100) / 100 - 0.5) * 0.16;
      stone.rotation.x = -0.05;
      const plate = new THREE.Mesh(G.plate, M.plate);
      plate.position.set(0, 0.6, 0.095);
      stone.add(plate);
      const mound = new THREE.Mesh(G.mound, M.grave);
      mound.position.z = 0.55;
      const ember = new THREE.Mesh(G.ember, M.ember);
      ember.position.set(0, 0.08, 0.3);
      const light = new THREE.PointLight(COLORS.ember, 0.9, 2.2, 2);
      light.position.set(0, 0.3, 0.45);
      root.add(stone, mound, ember, light);
      return {
        spirit: 'tombstone',
        root,
        tick(t, rm) {
          const pulse = rm ? 1 : 0.65 + Math.sin(t * 2.2 + phase) * 0.35;
          light.intensity = 0.9 * pulse;
          ember.scale.setScalar(0.8 + pulse * 0.4);
        },
        dispose() {
          light.dispose();
        },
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
