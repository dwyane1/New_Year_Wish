import * as THREE from 'three';
import { sanitizeNormals } from '../world/mathUtils';

export const FLOWER_SPECIES = [
  {
    id: 'cosmos',
    name: 'Garden Cosmos',
    latin: 'Cosmos bipinnatus',
    note: 'Paper-light petals drifting softly through golden air.',
    palette: ['#f28aa7', '#f7b2be', '#f07167', '#fad2e1', '#f7a072', '#fff1f3'],
    height: 0.92,
    headOffset: 0.92,
    noiseOffset: [1.3, 4.7],
    noiseScale: 0.08,
    threshold: 0.42,
    densityWeight: 1.35,
  },
  {
    id: 'poppy',
    name: 'Field Poppy',
    latin: 'Papaver rhoeas',
    note: 'Silky scarlet cups catching every low amber sunbeam.',
    palette: ['#e0473b', '#ec6244', '#d6333c', '#f27850', '#c9382e'],
    height: 0.72,
    headOffset: 0.72,
    noiseOffset: [12.4, 2.1],
    noiseScale: 0.09,
    threshold: 0.45,
    densityWeight: 1.15,
  },
  {
    id: 'daisy',
    name: 'Meadow Daisy',
    latin: 'Leucanthemum vulgare',
    note: 'Sun-faced ivory rays nodding in quiet morning rhythm.',
    palette: ['#fffdf5', '#f9f5e6', '#f4efe0', '#fef7d9'],
    height: 0.58,
    headOffset: 0.58,
    noiseOffset: [7.8, 19.3],
    noiseScale: 0.095,
    threshold: 0.42,
    densityWeight: 1.25,
  },
  {
    id: 'lavender',
    name: 'Wild Lavender',
    latin: 'Lavandula angustifolia',
    note: 'Fragrant violet spires swaying together like waves.',
    palette: ['#8b68c9', '#9f7ee0', '#7a58b8', '#b091ea', '#6e52a8'],
    height: 0.88,
    headOffset: 0.78,
    noiseOffset: [23.1, 9.6],
    noiseScale: 0.075,
    threshold: 0.44,
    densityWeight: 1.35,
  },
  {
    id: 'sunflower',
    name: 'Golden Sunflower',
    latin: 'Helianthus annuus',
    note: 'Warm radiant halos turning gently toward the evening glow.',
    palette: ['#ffb703', '#f9a825', '#ffc93c', '#f4a226'],
    height: 1.26,
    headOffset: 1.24,
    noiseOffset: [31.5, 14.2],
    noiseScale: 0.065,
    threshold: 0.52,
    densityWeight: 0.72,
  },
  {
    id: 'iris',
    name: 'Velvet Iris',
    latin: 'Iris germanica',
    note: 'Sculpted indigo petals unfolding in the soft meadow light.',
    palette: ['#5c63d6', '#725bd4', '#4e73df', '#8565d9', '#6154bd'],
    height: 0.94,
    headOffset: 0.9,
    noiseOffset: [42.0, 5.4],
    noiseScale: 0.088,
    threshold: 0.47,
    densityWeight: 0.95,
  },
  {
    id: 'tulip',
    name: 'White Tulip',
    latin: 'Tulipa alba',
    note: 'Luminous chalice petals glowing softly against the breeze.',
    palette: ['#f8f5ef', '#fffaf2', '#f2ece1', '#f9eef0'],
    height: 0.68,
    headOffset: 0.66,
    noiseOffset: [16.8, 33.9],
    noiseScale: 0.095,
    threshold: 0.46,
    densityWeight: 1.0,
  },
  {
    id: 'meadow',
    name: 'Meadow Buttercup',
    latin: 'Ranunculus acris',
    note: 'Bright wildflowers woven softly between taller stems.',
    palette: ['#ffd452', '#a8c8f0', '#f6c3d0', '#ffe680', '#cbb6f2', '#fef0b8'],
    height: 0.44,
    headOffset: 0.42,
    noiseOffset: [51.2, 27.6],
    noiseScale: 0.11,
    threshold: 0.34,
    densityWeight: 1.45,
  },
];

// Minimal self-contained BufferGeometry merger producing non-indexed positions/normals/colors/aBend
function mergeGeometries(parts) {
  let totalVerts = 0;
  const normalized = parts.map(({ geo, color, bendHeight }) => {
    const nonIdx = geo.index ? geo.toNonIndexed() : geo.clone();
    nonIdx.computeVertexNormals();
    sanitizeNormals(nonIdx, 0, 1, 0);
    const count = nonIdx.attributes.position.count;
    totalVerts += count;
    return { geo: nonIdx, count, color, bendHeight };
  });

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const bends = new Float32Array(totalVerts);

  const tmpCol = new THREE.Color();
  let offset = 0;

  for (const part of normalized) {
    const pAttr = part.geo.attributes.position;
    const nAttr = part.geo.attributes.normal;
    tmpCol.set(part.color || '#ffffff');

    for (let i = 0; i < part.count; i++) {
      const idx3 = (offset + i) * 3;
      const py = pAttr.getY(i);
      positions[idx3] = pAttr.getX(i);
      positions[idx3 + 1] = py;
      positions[idx3 + 2] = pAttr.getZ(i);

      normals[idx3] = nAttr.getX(i);
      normals[idx3 + 1] = nAttr.getY(i);
      normals[idx3 + 2] = nAttr.getZ(i);

      colors[idx3] = tmpCol.r;
      colors[idx3 + 1] = tmpCol.g;
      colors[idx3 + 2] = tmpCol.b;

      const b = Math.max(0, Math.min(1, py / Math.max(part.bendHeight, 0.1)));
      bends[offset + i] = b * b;
    }

    offset += part.count;
    part.geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.setAttribute('aBend', new THREE.BufferAttribute(bends, 1));
  merged.computeBoundingSphere();
  return merged;
}

// Helper: curved organic petal shape extending along +Z from origin
function makePetalGeometry({ length = 0.14, width = 0.055, arch = 0.03, cup = 0.015, tipTaper = 0.55, notch = 0 }) {
  const geo = new THREE.PlaneGeometry(width, length, 3, 4);
  geo.translate(0, length * 0.5, 0);
  geo.rotateX(-Math.PI / 2); // now lies along -Z..0, flip to +Z
  geo.rotateY(Math.PI);

  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const t = Math.max(0, Math.min(1, z / length)); // 0 base -> 1 tip
    const u = x / (width * 0.5); // -1..1

    // Rounded petal silhouette
    const widthProfile = Math.sin(Math.pow(t, 0.62) * Math.PI) * (1 - tipTaper * 0.18) + (1 - t) * 0.14;
    const newX = x * widthProfile;

    // Gentle upward/downward arch + lateral cupping
    let newY = Math.sin(t * Math.PI * 0.85) * arch - t * t * arch * 0.35;
    newY += (u * u) * cup * Math.sin(t * Math.PI);

    // Optional petal notch at tip (for cosmos!)
    const notchPull = notch > 0 && t > 0.85 ? (1 - Math.abs(u)) * notch * ((t - 0.85) / 0.15) : 0;

    p.setXYZ(i, newX, newY, z - notchPull);
  }
  geo.computeVertexNormals();
  sanitizeNormals(geo, 0, 1, 0);
  return geo;
}

// Helper: slightly curved stem cylinder from ground to flower head
function makeStem(height, radiusBottom = 0.012, radiusTop = 0.008, leanX = 0.025, leanZ = 0.015) {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 5, 4);
  geo.translate(0, height * 0.5, 0);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const t = Math.max(0, y / height);
    p.setX(i, p.getX(i) + t * t * leanX);
    p.setZ(i, p.getZ(i) + t * t * leanZ);
  }
  geo.computeVertexNormals();
  sanitizeNormals(geo, 0, 1, 0);
  return { geo, tipX: leanX, tipZ: leanZ };
}

function makeStemLeaf(length = 0.18, width = 0.05) {
  const g = makePetalGeometry({ length, width, arch: 0.04, cup: -0.012, tipTaper: 0.6 });
  g.rotateX(-0.55);
  return g;
}

export function buildSpeciesGeometry(speciesId) {
  const petalParts = [];
  const structParts = [];

  if (speciesId === 'cosmos') {
    const h = 0.92;
    const stem = makeStem(h, 0.009, 0.006, 0.04, 0.02);
    structParts.push({ geo: stem.geo, color: '#456a2c', bendHeight: h });

    // Golden disc center
    const center = new THREE.SphereGeometry(0.032, 7, 5);
    center.scale(1, 0.55, 1);
    center.translate(stem.tipX, h, stem.tipZ);
    structParts.push({ geo: center, color: '#e6b432', bendHeight: h });

    // Two feathery leaves
    for (let i = 0; i < 2; i++) {
      const lf = makeStemLeaf(0.16, 0.035);
      lf.rotateY(i * Math.PI + 0.4);
      lf.translate(stem.tipX * 0.25, h * (0.3 + i * 0.18), stem.tipZ * 0.25);
      structParts.push({ geo: lf, color: '#3f6327', bendHeight: h });
    }

    // 8 broad delicately notched petals
    const count = 8;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const pg = makePetalGeometry({ length: 0.135, width: 0.072, arch: 0.028, cup: 0.012, notch: 0.014 });
      pg.rotateX(-0.18 + (i % 2) * 0.08);
      pg.rotateY(ang);
      pg.translate(stem.tipX, h, stem.tipZ);
      petalParts.push({ geo: pg, color: '#ffffff', bendHeight: h });
    }
  } else if (speciesId === 'poppy') {
    const h = 0.72;
    const stem = makeStem(h, 0.01, 0.007, -0.025, 0.03);
    structParts.push({ geo: stem.geo, color: '#4e6f31', bendHeight: h });

    // Dark obsidian seed pod center
    const center = new THREE.SphereGeometry(0.034, 7, 5);
    center.scale(1, 0.65, 1);
    center.translate(stem.tipX, h + 0.015, stem.tipZ);
    structParts.push({ geo: center, color: '#2b1f22', bendHeight: h });

    // 4 broad cupped silky petals
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.2;
      const pg = makePetalGeometry({ length: 0.14, width: 0.155, arch: 0.055, cup: 0.035 });
      pg.rotateX(-0.55 - (i % 2) * 0.12);
      pg.rotateY(ang);
      pg.translate(stem.tipX, h, stem.tipZ);
      petalParts.push({ geo: pg, color: '#ffffff', bendHeight: h });
    }
  } else if (speciesId === 'daisy') {
    const h = 0.58;
    const stem = makeStem(h, 0.009, 0.006, 0.02, -0.02);
    structParts.push({ geo: stem.geo, color: '#3f6727', bendHeight: h });

    const center = new THREE.SphereGeometry(0.04, 8, 5);
    center.scale(1, 0.52, 1);
    center.translate(stem.tipX, h + 0.006, stem.tipZ);
    structParts.push({ geo: center, color: '#f2b71d', bendHeight: h });

    const lf = makeStemLeaf(0.14, 0.042);
    lf.rotateY(1.2);
    lf.translate(0, h * 0.26, 0);
    structParts.push({ geo: lf, color: '#3b6123', bendHeight: h });

    const count = 12;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const pg = makePetalGeometry({ length: 0.115, width: 0.028, arch: 0.012, cup: 0.004 });
      pg.rotateX(0.08 + (i % 2) * 0.05);
      pg.rotateY(ang);
      pg.translate(stem.tipX, h, stem.tipZ);
      petalParts.push({ geo: pg, color: '#ffffff', bendHeight: h });
    }
  } else if (speciesId === 'lavender') {
    const h = 0.88;
    // Cluster of 3 slender lavender stalks per plant for lush volume
    const offsets = [
      [0, 0, 0.03, 0.02],
      [-0.06, 0.04, -0.05, 0.04],
      [0.05, -0.04, 0.07, -0.03],
    ];
    offsets.forEach(([ox, oz, lx, lz], sIdx) => {
      const sh = h * (0.86 + (sIdx === 0 ? 0.14 : sIdx * 0.03));
      const stem = makeStem(sh, 0.007, 0.005, lx, lz);
      stem.geo.translate(ox, 0, oz);
      structParts.push({ geo: stem.geo, color: '#587148', bendHeight: h });

      // Stacked whorls of florets forming the tapered lavender spike
      const rings = 6;
      for (let r = 0; r < rings; r++) {
        const t = r / (rings - 1);
        const ry = sh * (0.64 + t * 0.34);
        const rad = (1 - t * 0.45) * 0.026;
        const florets = r === rings - 1 ? 2 : 3;
        for (let f = 0; f < florets; f++) {
          const ang = (f / florets) * Math.PI * 2 + r * 0.9;
          const bud = new THREE.SphereGeometry(rad * 0.82, 5, 4);
          bud.scale(0.9, 1.35, 0.9);
          bud.translate(
            ox + stem.tipX * (ry / sh) + Math.cos(ang) * rad * 0.72,
            ry,
            oz + stem.tipZ * (ry / sh) + Math.sin(ang) * rad * 0.72
          );
          petalParts.push({ geo: bud, color: '#ffffff', bendHeight: h });
        }
      }
    });
  } else if (speciesId === 'sunflower') {
    const h = 1.26;
    const stem = makeStem(h, 0.024, 0.016, 0.04, -0.03);
    structParts.push({ geo: stem.geo, color: '#3b6124', bendHeight: h });

    // Broad sunflower leaves
    for (let i = 0; i < 3; i++) {
      const lf = makeStemLeaf(0.28, 0.15);
      lf.rotateY(i * 2.1 + 0.3);
      lf.translate(stem.tipX * 0.3, h * (0.28 + i * 0.18), stem.tipZ * 0.3);
      structParts.push({ geo: lf, color: '#3a5d22', bendHeight: h });
    }

    // Large dark chocolate seed head facing gently back toward viewer / sky
    const headPitch = 0.55;
    const disc = new THREE.CylinderGeometry(0.115, 0.1, 0.04, 12);
    disc.rotateX(Math.PI / 2 - headPitch);
    disc.translate(stem.tipX, h, stem.tipZ);
    structParts.push({ geo: disc, color: '#3a2210', bendHeight: h });

    const count = 14;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const pg = makePetalGeometry({ length: 0.165, width: 0.056, arch: 0.022, cup: 0.008 });
      pg.translate(0, 0, 0.085);
      pg.rotateY(ang);
      pg.rotateX(Math.PI / 2 - headPitch);
      pg.translate(stem.tipX, h, stem.tipZ);
      petalParts.push({ geo: pg, color: '#ffffff', bendHeight: h });
    }
  } else if (speciesId === 'iris') {
    const h = 0.94;
    const stem = makeStem(h, 0.012, 0.009, 0.02, 0.025);
    structParts.push({ geo: stem.geo, color: '#466a38', bendHeight: h });

    // Sword-like iris leaves at base
    for (let i = 0; i < 2; i++) {
      const lf = makePetalGeometry({ length: 0.52, width: 0.065, arch: 0.05, cup: 0.01 });
      lf.rotateX(-1.32);
      lf.rotateY(i * 2.7 + 0.5);
      structParts.push({ geo: lf, color: '#44683a', bendHeight: h });
    }

    // Golden beard crest
    const crest = new THREE.SphereGeometry(0.026, 6, 4);
    crest.translate(stem.tipX, h + 0.02, stem.tipZ);
    structParts.push({ geo: crest, color: '#f4c030', bendHeight: h });

    // 3 upright standards
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2;
      const pg = makePetalGeometry({ length: 0.16, width: 0.075, arch: 0.04, cup: 0.025 });
      pg.rotateX(-1.15);
      pg.rotateY(ang);
      pg.translate(stem.tipX, h, stem.tipZ);
      petalParts.push({ geo: pg, color: '#ffffff', bendHeight: h });
    }
    // 3 graceful drooping falls
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + Math.PI / 3;
      const pg = makePetalGeometry({ length: 0.18, width: 0.088, arch: 0.065, cup: -0.018 });
      pg.rotateX(0.45);
      pg.rotateY(ang);
      pg.translate(stem.tipX, h, stem.tipZ);
      petalParts.push({ geo: pg, color: '#ffffff', bendHeight: h });
    }
  } else if (speciesId === 'tulip') {
    const h = 0.68;
    const stem = makeStem(h, 0.011, 0.008, -0.02, 0.018);
    structParts.push({ geo: stem.geo, color: '#4c7338', bendHeight: h });

    // Two wide arching tulip leaves
    for (let i = 0; i < 2; i++) {
      const lf = makePetalGeometry({ length: 0.34, width: 0.09, arch: 0.04, cup: 0.02 });
      lf.rotateX(-1.1);
      lf.rotateY(i * Math.PI + 0.6);
      lf.translate(0, 0.05, 0);
      structParts.push({ geo: lf, color: '#486e37', bendHeight: h });
    }

    // 6 overlapping chalice cup petals
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      const outer = i % 2 === 0;
      const pg = makePetalGeometry({ length: 0.145, width: 0.082, arch: 0.036, cup: 0.028 });
      pg.rotateX(outer ? -1.16 : -1.28);
      pg.rotateY(ang);
      pg.translate(
        stem.tipX + Math.sin(ang) * (outer ? 0.016 : 0.009),
        h - 0.015,
        stem.tipZ + Math.cos(ang) * (outer ? 0.016 : 0.009)
      );
      petalParts.push({ geo: pg, color: '#ffffff', bendHeight: h });
    }
  } else {
    // Small meadow wildflower cluster (3 delicate blooms on one tuft)
    const h = 0.44;
    const subBlooms = [
      [0, 0, 0.44],
      [-0.08, 0.05, 0.36],
      [0.07, -0.06, 0.40],
    ];
    subBlooms.forEach(([ox, oz, bh]) => {
      const stem = makeStem(bh, 0.006, 0.004, ox * 0.4, oz * 0.4);
      stem.geo.translate(ox, 0, oz);
      structParts.push({ geo: stem.geo, color: '#476b2d', bendHeight: h });

      const c = new THREE.SphereGeometry(0.018, 5, 4);
      c.translate(ox + stem.tipX, bh, oz + stem.tipZ);
      structParts.push({ geo: c, color: '#f2b71d', bendHeight: h });

      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const pg = makePetalGeometry({ length: 0.058, width: 0.042, arch: 0.018, cup: 0.012 });
        pg.rotateX(-0.28);
        pg.rotateY(ang);
        pg.translate(ox + stem.tipX, bh, oz + stem.tipZ);
        petalParts.push({ geo: pg, color: '#ffffff', bendHeight: h });
      }
    });
  }

  return {
    petalGeo: mergeGeometries(petalParts),
    structGeo: mergeGeometries(structParts),
  };
}
