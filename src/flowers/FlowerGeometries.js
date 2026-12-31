// High-craft procedural 3D flower models (11 species, individual curved petals,
// sculpted calyxes/stems/leaves, inspired by her-garden/src/flowers/geometry.js).
// Attributes: aK (0 root .. 1 head for wind bend), aPetal (1 on petals for tinting),
//             color (linear vertex color), normal (NaN-sanitized).
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const HEAD = 1.6; // storybook generous blooms

class Builder {
  constructor(height) {
    this.H = height;
    this.pos = [];
    this.col = [];
    this.k = [];
    this.pet = [];
    this.idx = [];
  }

  vert(p, c, petal) {
    this.pos.push(p.x, p.y, p.z);
    this.col.push(c.r, c.g, c.b);
    this.k.push(Math.max(0, Math.min(1.2, p.y / Math.max(0.1, this.H))));
    this.pet.push(petal ? 1 : 0);
    return this.pos.length / 3 - 1;
  }

  grid(nu, nv, f, color, petal = false) {
    const base = this.pos.length / 3;
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        this.vert(f(i / nu, j / nv), color(i / nu, j / nv), petal);
      }
    }
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = base + i * (nv + 1) + j;
        const b = a + nv + 1;
        this.idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }

  tube(curve, r0, r1, color, radial = 5, segs = 6) {
    const frames = curve.computeFrenetFrames(segs, false);
    this.grid(
      segs,
      radial,
      (u, v) => {
        const i = Math.round(u * segs);
        const p = curve.getPointAt(u);
        const a = v * Math.PI * 2;
        const r = r0 + (r1 - r0) * u;
        return p
          .addScaledVector(frames.normals[i], Math.cos(a) * r)
          .addScaledVector(frames.binormals[i], Math.sin(a) * r);
      },
      (u) => color.clone().multiplyScalar(0.75 + 0.35 * u)
    );
  }

  leaf(base, dir, len, wid, color, fold = 0.35, droop = 0.4) {
    const d = dir.clone().normalize();
    const side = d.clone().cross(V(0, 1, 0)).normalize();
    if (side.lengthSq() < 0.1) side.set(1, 0, 0);
    const up = side.clone().cross(d).normalize();
    this.grid(5, 4, (u, v) => {
      const s = v * 2 - 1;
      const w = wid * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 0.9);
      return base
        .clone()
        .addScaledVector(d, u * len)
        .addScaledVector(side, s * w)
        .addScaledVector(up, Math.abs(s) * w * fold - droop * u * u * len);
    }, (u, v) => color.clone().multiplyScalar(0.7 + 0.45 * u * (1 - Math.abs(v * 2 - 1) * 0.3)));
  }

  petal(
    c,
    theta,
    tilt,
    len,
    wid,
    color,
    { cup = 0.3, curl = 0, shape, notch = 0, segU = 4, segV = 3, dark = 0.55, lift = 0 } = {}
  ) {
    len *= HEAD;
    wid *= HEAD;
    lift *= HEAD;
    const radial = V(Math.cos(theta), 0, Math.sin(theta));
    const side = V(-Math.sin(theta), 0, Math.cos(theta));
    const sh = shape || ((u) => Math.sin(Math.PI * Math.pow(u, 0.75)));
    this.grid(
      segU,
      segV,
      (u, v) => {
        const s = v * 2 - 1;
        const a = tilt + curl * u;
        const dirU = radial.clone().multiplyScalar(Math.cos(a)).add(V(0, Math.sin(a), 0));
        const nrm = radial.clone().multiplyScalar(-Math.sin(a)).add(V(0, Math.cos(a), 0));
        let L = u * len;
        if (notch) L -= notch * len * (1 - Math.abs(s)) * Math.pow(u, 6);
        const w = wid * sh(u);
        return c
          .clone()
          .addScaledVector(dirU, L)
          .addScaledVector(side, s * w)
          .addScaledVector(nrm, cup * w * s * s + lift * u);
      },
      (u, v) =>
        color
          .clone()
          .multiplyScalar(dark + (1.12 - dark) * Math.pow(u, 0.7) - 0.08 * Math.abs(v * 2 - 1)),
      true
    );
  }

  dome(c, r, h, color, seg = 6, petal = false) {
    r *= HEAD;
    h *= HEAD;
    this.grid(
      seg,
      seg * 2,
      (u, v) => {
        const th = u * Math.PI * 0.5;
        const ph = v * Math.PI * 2;
        return c
          .clone()
          .add(V(Math.sin(th) * Math.cos(ph) * r, Math.cos(th) * h, Math.sin(th) * Math.sin(ph) * r));
      },
      (u) => color.clone().multiplyScalar(1.05 - 0.35 * u),
      petal
    );
  }

  blob(c, rx, ry, rz, color, petal = false, seg = 4) {
    rx *= HEAD;
    ry *= HEAD;
    rz *= HEAD;
    this.grid(
      seg,
      seg + 1,
      (u, v) => {
        const th = u * Math.PI;
        const ph = v * Math.PI * 2;
        return c
          .clone()
          .add(V(Math.sin(th) * Math.cos(ph) * rx, Math.cos(th) * ry, Math.sin(th) * Math.sin(ph) * rz));
      },
      (u) => color.clone().multiplyScalar(1.1 - 0.4 * u),
      petal
    );
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aK', new THREE.Float32BufferAttribute(this.k, 1));
    g.setAttribute('aPetal', new THREE.Float32BufferAttribute(this.pet, 1));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    // Sanitize degenerate normals so normalize(0) never creates NaN under bloom
    const n = g.attributes.normal.array;
    for (let i = 0; i < n.length; i += 3) {
      const l = Math.hypot(n[i], n[i + 1], n[i + 2]);
      if (!(l > 1e-4)) {
        n[i] = 0;
        n[i + 1] = 1;
        n[i + 2] = 0;
      }
    }
    g.computeBoundingSphere();
    return g;
  }
}

const C = (h) => new THREE.Color(h);
const STEM = C('#4c8a2f');
const LEAF = C('#3f8a2c');
const stemCurve = (h, bx = 0.04, bz = 0.02) =>
  new THREE.CatmullRomCurve3([V(0, 0, 0), V(bx * 0.4, h * 0.35, bz * 0.3), V(bx, h * 0.7, bz), V(bx * 0.6, h, bz * 0.5)]);
const top = (h, bx = 0.04, bz = 0.02) => V(bx * 0.6, h, bz * 0.5);

// 9 lush sculpted 3D species (Poppies & Cosmos are rendered as REAL botanical photographs in PhotoFlowers.jsx!)
export const FLOWER_SPECIES = [
  {
    id: 'rose',
    name: 'Garden Rose',
    latin: 'Rosa × centifolia',
    note: 'Layered velvet petals opening softly in the amber light.',
    palette: ['#f27da2', '#ffc6d9', '#f79ab8', '#ffdce7', '#eb658f'],
    height: 0.85,
    headOffset: 0.85,
    scale: [0.88, 1.18],
    noiseOffset: [4.2, 11.7],
    noiseScale: 0.13,
    weight: 0.82,
    build() {
      const h = 0.85;
      const b = new Builder(h);
      const c = top(h, 0.03, 0.03);
      b.tube(stemCurve(h, 0.03, 0.03), 0.014, 0.011, C('#3f7a2a'));
      for (const [y, a] of [[0.3, 0.4], [0.5, 2.6], [0.66, 4.4]]) {
        b.leaf(V(0.01, y, 0), V(Math.cos(a), 0.45, Math.sin(a)), 0.13, 0.045, C('#2f6e26'), 0.2, 0.25);
      }
      for (let i = 0; i < 5; i++) {
        b.petal(c.clone().add(V(0, -0.05, 0)), i * 1.257 + 0.3, -0.25, 0.06, 0.02, C('#3f7a2a'), { cup: 0.2, dark: 0.8, segU: 2, segV: 2 });
      }
      const pink = C('#f07a9e');
      const rings = [
        [3, 1.35, 0.05, 0.05, 0.03],
        [5, 1.05, 0.07, 0.06, 0.015],
        [6, 0.7, 0.09, 0.075, 0.0],
        [7, 0.35, 0.105, 0.085, -0.012],
      ];
      rings.forEach(([n, tilt, len, wid, dy], r) => {
        for (let i = 0; i < n; i++) {
          b.petal(c.clone().add(V(0, dy, 0)), (i / n) * Math.PI * 2 + r * 0.7, tilt, len, wid, pink, {
            cup: 0.9 - r * 0.12,
            curl: -0.3 + r * 0.25,
            dark: 0.5 + r * 0.06,
            segU: 4,
            segV: 3,
            shape: (u) => Math.sqrt(Math.max(0, 1 - Math.pow(2 * u - 1, 2))),
          });
        }
      });
      return b.build();
    },
  },
  {
    id: 'lavender',
    name: 'Wild Lavender',
    latin: 'Lavandula angustifolia',
    note: 'Fragrant violet spires swaying together like waves.',
    palette: ['#8d6ad6', '#e8dcff', '#a888eb', '#7957c4'],
    height: 1.0,
    headOffset: 0.92,
    scale: [0.92, 1.28],
    noiseOffset: [23.1, 9.6],
    noiseScale: 0.12,
    weight: 1.15,
    build() {
      const h = 1.0;
      const b = new Builder(h);
      const purple = C('#8566d0');
      [
        [0, 0, 1.0],
        [0.06, 0.04, 0.88],
        [-0.05, 0.05, 0.93],
        [0.02, -0.06, 0.82],
      ].forEach(([dx, dz, sc]) => {
        const hh = h * sc;
        const curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(dx * 0.6, hh * 0.45, dz * 0.6), V(dx, hh, dz)]);
        b.tube(curve, 0.005, 0.0035, C('#6f8f5a'), 4, 5);
        const start = 0.6;
        b.grid(
          14,
          7,
          (u, v) => {
            const t = start + (1 - start) * u;
            const p = curve.getPointAt(Math.min(t, 0.999));
            const whorl = 0.65 + 0.35 * Math.abs(Math.sin(u * Math.PI * 6.5));
            const r = 0.013 * (1 - 0.55 * u) * whorl * 1.6;
            const a = v * Math.PI * 2;
            return p.add(V(Math.cos(a) * r, 0, Math.sin(a) * r));
          },
          (u) => purple.clone().multiplyScalar(0.6 + 0.5 * Math.abs(Math.sin(u * Math.PI * 6.5)) + 0.15 * u),
          true
        );
      });
      for (let i = 0; i < 6; i++) {
        b.leaf(V(0, 0.02, 0), V(Math.cos(i), 1.2, Math.sin(i)), 0.2, 0.01, C('#8aa87a'), 0.2, 0.3);
      }
      return b.build();
    },
  },
  {
    id: 'daisy',
    name: 'Oxeye Daisy',
    latin: 'Leucanthemum vulgare',
    note: 'Sun-faced ivory rays nodding in quiet golden rhythm.',
    palette: ['#ffffff', '#fffdf2', '#f7f3e4'],
    height: 0.62,
    headOffset: 0.62,
    scale: [0.78, 1.15],
    noiseOffset: [7.8, 19.3],
    noiseScale: 0.13,
    weight: 1.1,
    build() {
      const h = 0.62;
      const b = new Builder(h);
      const c = top(h, 0.03, 0.01);
      b.tube(stemCurve(h, 0.03, 0.01), 0.008, 0.006, STEM);
      b.leaf(V(0, 0.03, 0), V(1, 0.4, 0.3), 0.14, 0.03, LEAF);
      b.leaf(V(0, 0.03, 0), V(-0.7, 0.4, -0.5), 0.13, 0.03, LEAF);
      for (let i = 0; i < 18; i++) {
        b.petal(c, (i / 18) * Math.PI * 2, 0.12, 0.085, 0.016, C('#fbfbf4'), {
          cup: 0.25,
          curl: -0.25,
          dark: 0.85,
          segU: 3,
          segV: 2,
        });
      }
      b.dome(c.clone().add(V(0, 0.004, 0)), 0.032, 0.02, C('#f2c21b'));
      return b.build();
    },
  },
  {
    id: 'cornflower',
    name: 'Cornflower',
    latin: 'Centaurea cyanus',
    note: 'Star-cut sapphire blossoms woven through the warm meadow.',
    palette: ['#ffffff', '#c9d6ff', '#e0e6ff', '#9ab4ff'],
    height: 0.78,
    headOffset: 0.78,
    scale: [0.82, 1.18],
    noiseOffset: [34.2, 6.9],
    noiseScale: 0.13,
    weight: 0.85,
    build() {
      const h = 0.78;
      const b = new Builder(h);
      const c = top(h, 0.04, 0.03);
      const blue = C('#3f68e0');
      b.tube(stemCurve(h, 0.04, 0.03), 0.007, 0.005, C('#6f9a5a'));
      b.leaf(V(0, 0.2, 0), V(1, 0.9, 0), 0.16, 0.012, C('#7aa070'), 0.2, 0.2);
      b.leaf(V(0, 0.35, 0), V(-1, 0.9, 0.3), 0.14, 0.01, C('#7aa070'), 0.2, 0.2);
      b.blob(c.clone().add(V(0, -0.02, 0)), 0.02, 0.025, 0.02, C('#5a7a4a'));
      for (let i = 0; i < 11; i++) {
        b.petal(c, (i / 11) * Math.PI * 2, 0.45, 0.06, 0.022, blue, {
          cup: -0.2,
          curl: -0.4,
          dark: 0.6,
          notch: 0.25,
          shape: (u) => 0.35 + 0.65 * u,
        });
      }
      for (let i = 0; i < 7; i++) {
        b.petal(c.clone().add(V(0, 0.01, 0)), (i / 7) * Math.PI * 2 + 0.3, 1.2, 0.03, 0.01, C('#4a2a8a'), {
          cup: 0.2,
          dark: 0.7,
          segU: 2,
          segV: 2,
        });
      }
      return b.build();
    },
  },
  {
    id: 'tulip',
    name: 'Garden Tulip',
    latin: 'Tulipa gesneriana',
    note: 'Luminous chalice petals glowing softly against the breeze.',
    palette: ['#ffffff', '#fff4e0', '#ff9cb8', '#ff6474', '#ffe36a'],
    height: 0.72,
    headOffset: 0.72,
    scale: [0.85, 1.18],
    noiseOffset: [16.8, 33.9],
    noiseScale: 0.13,
    weight: 0.85,
    build() {
      const h = 0.72;
      const b = new Builder(h);
      const c = top(h, 0.01, 0.0);
      const petal = C('#f7f3ee');
      b.tube(stemCurve(h, 0.01, 0.0), 0.011, 0.009, C('#5d9a44'));
      b.leaf(V(0, 0.02, 0), V(0.6, 1.4, 0.1), 0.36, 0.05, C('#6aa65a'), 0.6, 0.15);
      b.leaf(V(0, 0.02, 0), V(-0.6, 1.2, -0.3), 0.32, 0.05, C('#6aa65a'), 0.6, 0.2);
      for (let i = 0; i < 6; i++) {
        b.petal(c.clone().add(V(0, -0.01, 0)), (i / 6) * Math.PI * 2 + (i % 2) * 0.3, 1.32 - (i % 2) * 0.08, 0.15, 0.065, petal, {
          cup: 0.9,
          curl: -0.25,
          dark: 0.55,
          segU: 5,
          segV: 4,
          shape: (u) => Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 0.6),
        });
      }
      return b.build();
    },
  },
  {
    id: 'marigold',
    name: 'Marigold',
    latin: 'Tagetes erecta',
    note: 'Sun-warmed ruffled golden pompoms bright as lanterns.',
    palette: ['#ffffff', '#ffe6b0', '#ffd090'],
    height: 0.55,
    headOffset: 0.55,
    scale: [0.82, 1.15],
    noiseOffset: [62.1, 14.3],
    noiseScale: 0.13,
    weight: 0.85,
    build() {
      const h = 0.55;
      const b = new Builder(h);
      const c = top(h, 0.02, 0.02);
      const orange = C('#f4921a');
      b.tube(stemCurve(h, 0.02, 0.02), 0.012, 0.009, C('#3f7a2a'));
      for (let i = 0; i < 5; i++) {
        b.leaf(V(0, 0.08 + i * 0.07, 0), V(Math.cos(i * 2.2), 0.5, Math.sin(i * 2.2)), 0.12, 0.03, C('#2f6a24'), 0.3, 0.3);
      }
      for (let r = 0; r < 4; r++) {
        const n = 13 - r * 2;
        for (let i = 0; i < n; i++) {
          b.petal(c.clone().add(V(0, r * 0.012, 0)), (i / n) * Math.PI * 2 + r * 0.4, 0.15 + r * 0.38, 0.065 - r * 0.009, 0.03, orange, {
            cup: 0.5,
            curl: 0.2,
            notch: 0.15,
            dark: 0.55 + r * 0.08,
            segU: 3,
            segV: 2,
          });
        }
      }
      b.dome(c.clone().add(V(0, 0.04, 0)), 0.02, 0.012, C('#e07a10'));
      return b.build();
    },
  },
  {
    id: 'sunflower',
    name: 'Golden Sunflower',
    latin: 'Helianthus annuus',
    note: 'Warm radiant halos turning gently toward the evening glow.',
    palette: ['#ffffff', '#ffe6a0', '#ffd966'],
    height: 1.45,
    headOffset: 1.42,
    scale: [0.88, 1.15],
    noiseOffset: [31.5, 14.2],
    noiseScale: 0.12,
    weight: 0.62,
    build() {
      const h = 1.45;
      const b = new Builder(h);
      const curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(0.03, h * 0.5, 0.02), V(0.06, h * 0.9, 0.06), V(0.05, h, 0.12)]);
      b.tube(curve, 0.022, 0.016, C('#4f8a2c'), 6, 7);
      for (const [y, a] of [[0.35, 0.3], [0.55, 2.5], [0.75, 4.6], [0.95, 1.4]]) {
        b.leaf(V(0.02, y, 0.01), V(Math.cos(a), 0.35, Math.sin(a)), 0.26, 0.1, C('#3f7f2a'), 0.25, 0.35);
      }
      const c = V(0.05, h, 0.14);
      const face = (p) => p.clone().sub(c).applyAxisAngle(V(1, 0, 0), 1.15).add(c);
      const yellow = C('#ffc21a');
      const sub = new Builder(h);
      for (let r = 0; r < 2; r++) {
        for (let i = 0; i < 18; i++) {
          sub.petal(c, (i / 18) * Math.PI * 2 + r * 0.17, 0.05 + r * 0.25, 0.1 - r * 0.012, 0.022, yellow, {
            cup: 0.25,
            curl: -0.15,
            dark: 0.7,
            segU: 3,
            segV: 2,
          });
        }
      }
      sub.dome(c.clone().add(V(0, -0.005, 0)), 0.055, 0.02, C('#3a2210'), 7);
      sub.dome(c.clone().add(V(0, 0.002, 0)), 0.03, 0.022, C('#5a3a12'), 5);
      for (let i = 0; i < sub.pos.length; i += 3) {
        const p = face(V(sub.pos[i], sub.pos[i + 1], sub.pos[i + 2]));
        b.pos.push(p.x, p.y, p.z);
      }
      const off = b.k.length;
      b.col.push(...sub.col);
      b.k.push(...sub.k.map(() => 1));
      b.pet.push(...sub.pet);
      b.idx.push(...sub.idx.map((i) => i + off));
      return b.build();
    },
  },
  {
    id: 'iris',
    name: 'Bearded Iris',
    latin: 'Iris germanica',
    note: 'Sculpted indigo petals unfolding with golden beard crests.',
    palette: ['#ffffff', '#e8d8ff', '#d6c4ff'],
    height: 0.95,
    headOffset: 0.95,
    scale: [0.85, 1.12],
    noiseOffset: [42.0, 5.4],
    noiseScale: 0.125,
    weight: 0.68,
    build() {
      const h = 0.95;
      const b = new Builder(h);
      const c = top(h, 0.02, 0.0);
      const violet = C('#6a3fc8');
      b.tube(stemCurve(h, 0.02, 0.0), 0.01, 0.008, C('#5a8a4a'));
      for (let i = 0; i < 4; i++) {
        b.leaf(V(0, 0.01, 0), V(Math.cos(i * 1.6) * 0.25, 1.5, Math.sin(i * 1.6) * 0.25), 0.55, 0.035, C('#6a9a5a'), 0.5, 0.05);
      }
      for (let i = 0; i < 3; i++) {
        const th = (i / 3) * Math.PI * 2;
        b.petal(c, th, 0.35, 0.1, 0.05, violet, { cup: -0.25, curl: -1.5, dark: 0.45, segU: 5, segV: 3 });
        b.petal(c.clone().add(V(0, 0.004, 0)), th, 0.6, 0.04, 0.008, C('#f2c23a'), { cup: 0.4, curl: -0.6, dark: 0.9, segU: 2, segV: 2 });
        b.petal(c, th + Math.PI / 3, 1.25, 0.09, 0.045, violet.clone().multiplyScalar(1.25), { cup: 0.8, curl: 0.5, dark: 0.6, segU: 4, segV: 3 });
      }
      return b.build();
    },
  },
  {
    id: 'meadow',
    name: 'Meadow Wildflower',
    latin: 'Mixed wildflowers',
    note: 'Bright delicate wildflowers woven softly between taller stems.',
    palette: ['#ffe14a', '#ff9ec8', '#ffffff', '#9fc4ff', '#c79cff', '#ffb36a'],
    height: 0.4,
    headOffset: 0.4,
    scale: [0.75, 1.2],
    noiseOffset: [51.2, 27.6],
    noiseScale: 0.14,
    weight: 1.25,
    build() {
      const h = 0.4;
      const b = new Builder(h);
      const c = top(h, 0.02, 0.0);
      b.tube(stemCurve(h, 0.02, 0.0), 0.005, 0.004, STEM, 4, 4);
      b.leaf(V(0, 0.02, 0), V(1, 0.6, 0.2), 0.08, 0.016, LEAF);
      for (let i = 0; i < 5; i++) {
        b.petal(c, (i / 5) * Math.PI * 2, 0.3, 0.05, 0.024, C('#ffffff'), { cup: 0.3, dark: 0.75, segU: 3, segV: 2 });
      }
      b.dome(c.clone().add(V(0, 0.003, 0)), 0.012, 0.008, C('#f0b020'));
      return b.build();
    },
  },
];

export function buildSpeciesGeometry(speciesId) {
  const sp = FLOWER_SPECIES.find((s) => s.id === speciesId) || FLOWER_SPECIES[0];
  return sp.build();
}
