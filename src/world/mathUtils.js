// Deterministic seeded PRNG (Mulberry32) so natural drifts look curated and repeatable
export function createRNG(seed = 4219) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fast 2D hash-based value noise with smoothstep interpolation
function hash2(ix, iz) {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function noise2D(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x, z, octaves = 3) {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise2D(x * freq, z * freq);
    norm += amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return value / norm;
}

// Shared utility: replace zero-length / NaN vertex normals after computeVertexNormals()
export function sanitizeNormals(geometry, fallbackX = 0, fallbackY = 1, fallbackZ = 0) {
  const normalAttr = geometry.attributes.normal;
  if (!normalAttr) return geometry;
  for (let i = 0; i < normalAttr.count; i++) {
    const nx = normalAttr.getX(i);
    const ny = normalAttr.getY(i);
    const nz = normalAttr.getZ(i);
    const lenSq = nx * nx + ny * ny + nz * nz;
    if (!Number.isFinite(lenSq) || lenSq < 1e-6) {
      normalAttr.setXYZ(i, fallbackX, fallbackY, fallbackZ);
    } else {
      const inv = 1 / Math.sqrt(lenSq);
      normalAttr.setXYZ(i, nx * inv, ny * inv, nz * inv);
    }
  }
  normalAttr.needsUpdate = true;
  return geometry;
}
