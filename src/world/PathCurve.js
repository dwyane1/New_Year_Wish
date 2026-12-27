import * as THREE from 'three';

// In Three.js right-handed coordinates, when looking along +Z (forward),
// +X is LEFT and -X is RIGHT. So +0.34 puts the warm low sun ahead-left!
export const SUN_DIRECTION = new THREE.Vector3(0.36, 0.145, 0.922).normalize();
export const SUN_DISTANCE = 420;
export const SUN_OFFSET = SUN_DIRECTION.clone().multiplyScalar(SUN_DISTANCE);

// Single source of truth for the very gentle ground undulation (±0.38 m, no hills/walls)
export function getTerrainHeight(x, z) {
  return (
    Math.sin(x * 0.032) * Math.cos(z * 0.028) * 0.22 +
    Math.sin(x * 0.072 + 1.3) * Math.sin(z * 0.062 + 0.7) * 0.09 +
    Math.cos((x + z) * 0.018) * 0.07
  );
}

// Curated lush winding path (~120 m long) so every meter along the journey is overflowing with blooms!
export const PATH_LENGTH_Z = 120;

const RAW_POINTS = [
  [0, 0],
  [2.4, 15],
  [-3.2, 34],
  [3.6, 54],
  [-3.8, 76],
  [2.8, 98],
  [0, PATH_LENGTH_Z],
];

export const EYE_HEIGHT = 0.88;

const pathPoints = RAW_POINTS.map(
  ([x, z]) => new THREE.Vector3(x, getTerrainHeight(x, z) + EYE_HEIGHT, z)
);

export const walkPath = new THREE.CatmullRomCurve3(pathPoints, false, 'centripetal', 0.5);

// Pre-sampled dense points for fast clearance checks
const SAMPLE_COUNT = 240;
const sampledPath = new Float32Array(SAMPLE_COUNT * 2);
for (let i = 0; i < SAMPLE_COUNT; i++) {
  const pt = walkPath.getPointAt(i / (SAMPLE_COUNT - 1));
  sampledPath[i * 2] = pt.x;
  sampledPath[i * 2 + 1] = pt.z;
}

export function getDistanceToPath(x, z) {
  if (x < -12 || x > 12) return Math.abs(x) - 4;
  let minSq = Infinity;
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const px = sampledPath[i * 2];
    const pz = sampledPath[i * 2 + 1];
    const dx = x - px;
    const dz = z - pz;
    const dSq = dx * dx + dz * dz;
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

// Fast approximate path centerline X for a given Z so distributions hug the path tightly
export function getPathCenterX(z) {
  const clamped = Math.max(0, Math.min(PATH_LENGTH_Z, z));
  const idx = Math.min(
    SAMPLE_COUNT - 1,
    Math.floor((clamped / PATH_LENGTH_Z) * (SAMPLE_COUNT - 1))
  );
  return sampledPath[idx * 2];
}

// Warm golden-peach horizon haze (day) and deep moonlit indigo haze (night)
export const FOG_COLOR = '#efb17c';
export const FOG_COLOR_NIGHT = '#1b2747';
export const FOG_DENSITY = 0.0145;
export const FOG_DENSITY_NIGHT = 0.0155;
