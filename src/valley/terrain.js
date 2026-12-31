import { createRNG } from './math.js';

export const X0 = -190.0;
export const X1 = 190.0;
export const Z0 = 70.0;
export const Z1 = -700.0;
export const NX = 460;
export const NZ = 900;

export function riverX(z) {
  return 7.0 * Math.sin(z * 0.035) + 3.0 * Math.sin(z * 0.083 + 1.0);
}

// Keys cubic interpolation kernel (matches OpenCV INTER_CUBIC closely, a = -0.5)
function cubicWeight(t) {
  const a = -0.5;
  const x = Math.abs(t);
  if (x <= 1) return (a + 2) * x * x * x - (a + 3) * x * x + 1;
  if (x < 2) return a * x * x * x - 5 * a * x * x + 8 * a * x - 4 * a;
  return 0;
}

function valueNoise(rows, cols, cellRows, cellCols, seed) {
  const r = createRNG(seed);
  const gr = cellRows + 3;
  const gc = cellCols + 3;
  const grid = new Float32Array(gr * gc);
  for (let i = 0; i < grid.length; i++) grid[i] = r.random();

  const bigW = cols + Math.floor((cols * 3) / cellCols);
  const bigH = rows + Math.floor((rows * 3) / cellRows);
  const scaleX = gc / bigW;
  const scaleY = gr / bigH;

  // Precompute horizontal cubic weights
  const ix0 = new Int32Array(cols);
  const wx = new Float32Array(cols * 4);
  for (let x = 0; x < cols; x++) {
    const sx = (x + 0.5) * scaleX - 0.5;
    const base = Math.floor(sx);
    const f = sx - base;
    ix0[x] = base;
    wx[x * 4]     = cubicWeight(f + 1);
    wx[x * 4 + 1] = cubicWeight(f);
    wx[x * 4 + 2] = cubicWeight(f - 1);
    wx[x * 4 + 3] = cubicWeight(f - 2);
  }

  // Clamp index helper
  const cx = (i) => (i < 0 ? 0 : i >= gc ? gc - 1 : i);
  const cy = (j) => (j < 0 ? 0 : j >= gr ? gr - 1 : j);

  const out = new Float32Array(rows * cols);
  const rowBuf = new Float32Array(cols);

  for (let y = 0; y < rows; y++) {
    const sy = (y + 0.5) * scaleY - 0.5;
    const baseY = Math.floor(sy);
    const fy = sy - baseY;
    const wy0 = cubicWeight(fy + 1);
    const wy1 = cubicWeight(fy);
    const wy2 = cubicWeight(fy - 1);
    const wy3 = cubicWeight(fy - 2);

    const r0 = cy(baseY - 1) * gc;
    const r1 = cy(baseY) * gc;
    const r2 = cy(baseY + 1) * gc;
    const r3 = cy(baseY + 2) * gc;

    // Interpolate 4 rows vertically first into temporary horizontal taps
    for (let x = 0; x < cols; x++) {
      const bx = ix0[x];
      const c0 = cx(bx - 1);
      const c1 = cx(bx);
      const c2 = cx(bx + 1);
      const c3 = cx(bx + 2);
      const w0 = wx[x * 4];
      const w1 = wx[x * 4 + 1];
      const w2 = wx[x * 4 + 2];
      const w3 = wx[x * 4 + 3];

      const v0 = grid[r0 + c0] * w0 + grid[r0 + c1] * w1 + grid[r0 + c2] * w2 + grid[r0 + c3] * w3;
      const v1 = grid[r1 + c0] * w0 + grid[r1 + c1] * w1 + grid[r1 + c2] * w2 + grid[r1 + c3] * w3;
      const v2 = grid[r2 + c0] * w0 + grid[r2 + c1] * w1 + grid[r2 + c2] * w2 + grid[r2 + c3] * w3;
      const v3 = grid[r3 + c0] * w0 + grid[r3 + c1] * w1 + grid[r3 + c2] * w2 + grid[r3 + c3] * w3;

      rowBuf[x] = v0 * wy0 + v1 * wy1 + v2 * wy2 + v3 * wy3;
    }
    out.set(rowBuf, y * cols);
  }
  return out;
}

function fbm(rows, cols, baseR, baseC, seed, octaves = 5) {
  const out = new Float32Array(rows * cols);
  let amp = 1.0;
  let tot = 0.0;
  for (let o = 0; o < octaves; o++) {
    const cr = Math.max(2, Math.floor(baseR * Math.pow(2, o)));
    const cc = Math.max(2, Math.floor(baseC * Math.pow(2, o)));
    const layer = valueNoise(rows, cols, cr, cc, seed + o);
    for (let i = 0; i < out.length; i++) out[i] += amp * layer[i];
    tot += amp;
    amp *= 0.5;
  }
  const inv = 1.0 / tot;
  for (let i = 0; i < out.length; i++) out[i] *= inv;
  return out;
}

function sstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function buildHeightfield() {
  const xs = new Float32Array(NX);
  const zs = new Float32Array(NZ);
  for (let i = 0; i < NX; i++) xs[i] = X0 + ((X1 - X0) * i) / (NX - 1);
  for (let j = 0; j < NZ; j++) zs[j] = Z0 + ((Z1 - Z0) * j) / (NZ - 1);

  const n1 = fbm(NZ, NX, 12, 8, 11, 4);
  const n2 = fbm(NZ, NX, 6, 4, 23, 6);
  const n3 = fbm(NZ, NX, 4, 6, 37, 4);

  const H = new Float32Array(NZ * NX);
  const AD = new Float32Array(NZ * NX);
  const rw = 8.0;

  for (let j = 0; j < NZ; j++) {
    const z = zs[j];
    const rxc = riverX(z);
    const far = sstep(-380, -620, z);
    const row = j * NX;
    for (let i = 0; i < NX; i++) {
      const idx = row + i;
      const ad = Math.abs(xs[i] - rxc);
      AD[idx] = ad;

      const k = Math.min(1, Math.max(0, ad / rw));
      const bed = -5.5 * (1 - k * k) + 0.35 * k * k * k * k;
      const bank =
        0.35 +
        0.03 * Math.pow(Math.max(ad - rw, 0), 1.3) +
        0.9 * (n1[idx] - 0.5) * Math.min(1, Math.max(0, (ad - rw) / 6));
      let h = ad < rw ? bed : bank;
      h += 26 * sstep(22, 90, ad) * (0.45 + 0.75 * n2[idx]);
      const ridge = 1 - Math.abs(n3[idx] * 2 - 1);
      h += far * (30 + 110 * Math.pow(ridge, 1.3) * (0.4 + n2[idx])) * (0.25 + 0.75 * sstep(10, 90, ad));
      H[idx] = h;
    }
  }

  return { xs, zs, H, AD };
}

export function heightAt(H, x, z) {
  let fx = ((x - X0) / (X1 - X0)) * (NX - 1);
  let fz = ((z - Z0) / (Z1 - Z0)) * (NZ - 1);
  if (fx < 0) fx = 0;
  if (fx > NX - 1.001) fx = NX - 1.001;
  if (fz < 0) fz = 0;
  if (fz > NZ - 1.001) fz = NZ - 1.001;
  const i = fx | 0;
  const j = fz | 0;
  const u = fx - i;
  const v = fz - j;
  const r0 = j * NX + i;
  const r1 = (j + 1) * NX + i;
  return (
    H[r0] * (1 - u) * (1 - v) +
    H[r0 + 1] * u * (1 - v) +
    H[r1] * (1 - u) * v +
    H[r1 + 1] * u * v
  );
}
