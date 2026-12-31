import { riverX } from './terrain.js';
import { smooth } from './math.js';

// Extended scroll-based Mountain Valley journey (no video timeline!)
// Glides deep down the winding river from z=+24 all the way to z=-360 toward the sunset ridge.
export const DURATION = 28.0;
export const SUN_ELEV = (4.4 * Math.PI) / 180.0;
export const SUN_DIR = [0.0, Math.sin(SUN_ELEV), -Math.cos(SUN_ELEV)];

// (progress t, z down the valley, sideways offset, height, look ahead, look up/down)
export const KEYS = [
  [0.0,   24.0,   0.0,  22.0,  110.0, -14.0],  // Entering above the valley meadows
  [3.5,  -28.0,   2.8,   9.0,   80.0,  -5.5],  // Swooping down along the cherry blossoms
  [7.0,  -72.0,   0.2,   1.8,   34.0,  -0.4],  // Skimming right beside the golden lotus
  [11.0, -118.0, -1.6,   1.6,   34.0,  -0.6],  // Drifting through lanterns & fireflies
  [15.0, -168.0,  1.8,   2.4,   42.0,   0.0],  // Winding deeper past glowing riverbanks
  [19.0, -224.0, -1.5,   3.2,   48.0,   0.6],  // Passing beneath pink blossom arches
  [23.5, -290.0,  1.0,   6.2,   62.0,   1.6],  // Ascending along the valley wall
  [28.0, -356.0,  0.0,  14.5,   78.0,   3.2],  // Rising toward the cliffside sunset overlook
];

export const CHAPTERS = [];

function catmullRom(p0, p1, p2, p3, u) {
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * u +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * u3)
  );
}

export function cameraAt(t, lookYaw = 0, lookPitch = 0) {
  const clamped = Math.min(Math.max(t, 0.0), KEYS[KEYS.length - 1][0]);
  let i = 0;
  for (let k = 0; k < KEYS.length - 1; k++) {
    if (clamped >= KEYS[k][0]) i = k;
  }
  i = Math.max(0, Math.min(KEYS.length - 2, i));
  const u = (clamped - KEYS[i][0]) / (KEYS[i + 1][0] - KEYS[i][0]);
  const g = (idx, c) => KEYS[Math.max(0, Math.min(KEYS.length - 1, idx))][c];

  const z     = catmullRom(g(i - 1, 1), g(i, 1), g(i + 1, 1), g(i + 2, 1), u);
  const off   = catmullRom(g(i - 1, 2), g(i, 2), g(i + 1, 2), g(i + 2, 2), u);
  const y     = catmullRom(g(i - 1, 3), g(i, 3), g(i + 1, 3), g(i + 2, 3), u);
  const ahead = catmullRom(g(i - 1, 4), g(i, 4), g(i + 1, 4), g(i + 2, 4), u);
  const dy    = catmullRom(g(i - 1, 5), g(i, 5), g(i + 1, 5), g(i + 2, 5), u);

  const pos = [riverX(z) + off, y, z];
  const zt = z - ahead;
  let tx = riverX(zt) + off - pos[0];
  let ty = y + dy - pos[1];
  let tz = zt - pos[2];

  if (Math.abs(lookYaw) > 0.0001 || Math.abs(lookPitch) > 0.0001) {
    const dist = Math.hypot(tx, ty, tz) || 1;
    const baseYaw = Math.atan2(tx, -tz);
    const basePitch = Math.asin(Math.max(-0.98, Math.min(0.98, ty / dist)));
    const newYaw = baseYaw + lookYaw;
    const newPitch = Math.max(-1.0, Math.min(0.9, basePitch + lookPitch));
    const cp = Math.cos(newPitch);
    tx = Math.sin(newYaw) * cp * dist;
    ty = Math.sin(newPitch) * dist;
    tz = -Math.cos(newYaw) * cp * dist;
  }

  const tgt = [pos[0] + tx, pos[1] + ty, pos[2] + tz];
  const roll = 0.024 * Math.sin(clamped * 0.45);
  return { pos, tgt, roll };
}

export function duskAt(t) {
  return 0.22 * smooth(0, DURATION, t);
}
