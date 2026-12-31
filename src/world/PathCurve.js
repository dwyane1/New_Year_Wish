import * as THREE from 'three';

// In Three.js right-handed coordinates, when looking along +Z (forward),
// +X is LEFT and -X is RIGHT. So +0.34 puts the warm low sun ahead-left!
export const SUN_DIRECTION = new THREE.Vector3(0.36, 0.145, 0.922).normalize();
export const SUN_DISTANCE = 420;
export const SUN_OFFSET = SUN_DIRECTION.clone().multiplyScalar(SUN_DISTANCE);

// ONE long continuous 700m journey path:
//   z =   0..250m  -> Act 1: Golden-Hour Enchanted Flower Garden
//   z = 250..580m  -> Act 2: Sunset Mountain Valley with River, Lotus & Cherry Trees
//   z = 580..700m  -> Act 3: Climbing up to the Cliffside Bench & Wish Overlook
export const PATH_LENGTH_Z = 700;
export const GARDEN_END_Z = 250;
export const VALLEY_END_Z = 580;
export const CLIFF_Z = 700;
export const CLIFF_EDGE_BASE_Z = 704.6;
export const CLIFF_HEIGHT = 11.5;
export const EYE_HEIGHT = 0.88;

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Fast smooth river/path centerline along the whole 700m world
export function getPathCenterX(z) {
  if (z < GARDEN_END_Z - 4) {
    return Math.sin(z * 0.022) * 3.8 + Math.sin(z * 0.0085) * 2.1;
  }
  if (z < VALLEY_END_Z + 4) {
    const t = smoothstep(GARDEN_END_Z - 10, GARDEN_END_Z + 32, z);
    const gX = Math.sin(z * 0.022) * 3.8 + Math.sin(z * 0.0085) * 2.1;
    const vz = z - GARDEN_END_Z;
    const vX = Math.sin(vz * 0.028) * 7.2 + Math.sin(vz * 0.068 + 1.0) * 2.4;
    return gX * (1 - t) + vX * t;
  }
  // Smoothly align straight along x = 0 approaching the cliffside bench overlook!
  const t = smoothstep(VALLEY_END_Z - 8, CLIFF_Z - 28, z);
  const vz = z - GARDEN_END_Z;
  const vX = Math.sin(vz * 0.028) * 7.2 + Math.sin(vz * 0.068 + 1.0) * 2.4;
  return vX * (1 - t);
}

// Single continuous source of truth for ground height across ALL 3 zones!
export function getTerrainHeight(x, z) {
  // Base gentle undulation for the flower meadow
  const meadow =
    Math.sin(x * 0.032) * Math.cos(z * 0.028) * 0.22 +
    Math.sin(x * 0.072 + 1.3) * Math.sin(z * 0.062 + 0.7) * 0.09 +
    Math.cos((x + z) * 0.018) * 0.07;

  // Valley elevation (flat river center, rolling banks rising into tall canyon walls)
  const valleyBlend =
    smoothstep(GARDEN_END_Z - 14, GARDEN_END_Z + 28, z) *
    (1 - smoothstep(VALLEY_END_Z - 6, VALLEY_END_Z + 38, z));
  const riverCenter = getPathCenterX(z);
  const dx = Math.abs(x - riverCenter);
  const bankLift = smoothstep(3.2, 22.0, dx) * 3.6 + smoothstep(18.0, 58.0, dx) * 15.5;
  const valleyFloor = -0.35 + bankLift;

  // Climb smoothly up to the dramatic cliffside overlook plateau at z = 700
  const climb = smoothstep(VALLEY_END_Z - 10, CLIFF_Z - 16, z) * CLIFF_HEIGHT;

  // Past the cliff edge (z > 704.6), sheer rocky drop into the misty canyon!
  const cliffEdge = CLIFF_EDGE_BASE_Z - x * x * 0.018;
  const pastEdge = z > cliffEdge ? -Math.pow(z - cliffEdge, 1.65) * 2.8 : 0;

  return meadow * (1 - valleyBlend * 0.65) + valleyFloor * valleyBlend + climb + pastEdge;
}

// Build continuous CatmullRom path from z = 0 to z = 696 (just behind the cliffside bench at 700!)
const PATH_END_Z = CLIFF_Z - 4;
const RAW_Z = [];
for (let z = 0; z <= PATH_END_Z; z += 18) {
  RAW_Z.push(z);
}
if (RAW_Z[RAW_Z.length - 1] !== PATH_END_Z) RAW_Z.push(PATH_END_Z);

const pathPoints = RAW_Z.map((z) => {
  const x = getPathCenterX(z);
  // Keep camera gliding gently ~2.05m above water in the valley, ~0.88m in flower garden, ~1.56m behind cliff bench
  const vMix =
    smoothstep(GARDEN_END_Z - 8, GARDEN_END_Z + 28, z) *
    (1 - smoothstep(VALLEY_END_Z - 10, VALLEY_END_Z + 26, z));
  const cMix = smoothstep(CLIFF_Z - 34, PATH_END_Z, z);
  const eye = EYE_HEIGHT * (1 - vMix - cMix) + 2.05 * vMix + 1.56 * cMix;
  return new THREE.Vector3(x, getTerrainHeight(x, z) + eye, z);
});

export const walkPath = new THREE.CatmullRomCurve3(pathPoints, false, 'centripetal', 0.5);

// Pre-sampled dense points for fast clearance checks
const SAMPLE_COUNT = 520;
const sampledPath = new Float32Array(SAMPLE_COUNT * 2);
for (let i = 0; i < SAMPLE_COUNT; i++) {
  const pt = walkPath.getPointAt(i / (SAMPLE_COUNT - 1));
  sampledPath[i * 2] = pt.x;
  sampledPath[i * 2 + 1] = pt.z;
}

export function getDistanceToPath(x, z) {
  if (x < -18 || x > 18) return Math.abs(x) - 6;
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

// Compute smooth continuous atmospheric blend weights from camera Z position
export function getJourneyMixAtZ(z) {
  const valleyMix =
    smoothstep(GARDEN_END_Z - 20, GARDEN_END_Z + 38, z) *
    (1 - smoothstep(VALLEY_END_Z - 18, VALLEY_END_Z + 36, z));
  const sunsetMix =
    smoothstep(GARDEN_END_Z - 32, GARDEN_END_Z + 44, z) *
    (1 - smoothstep(VALLEY_END_Z - 28, VALLEY_END_Z + 34, z));
  const nightMix = smoothstep(VALLEY_END_Z - 36, CLIFF_Z - 32, z);
  const cliffMix = smoothstep(VALLEY_END_Z - 6, CLIFF_Z - 18, z);
  return { valleyMix, sunsetMix, nightMix, cliffMix };
}

export function getActiveZoneFromProgress(p) {
  if (p < 0.36) return 'garden';
  if (p < 0.83) return 'valley';
  return 'cliff';
}

export const ZONE_PROGRESS = {
  garden: 0.03,
  valley: 0.44,
  cliff: 0.992,
};

// Shared atmosphere colors
export const FOG_COLOR = '#efb17c';        // Golden-hour peach haze (Garden)
export const FOG_COLOR_SUNSET = '#cf7d7a'; // Rosy-amber sunset haze (Mountain Valley)
export const FOG_COLOR_NIGHT = '#1b2747';  // Moonlit indigo haze (Cliffside Wish)
export const FOG_DENSITY = 0.0135;
export const FOG_DENSITY_VALLEY = 0.0085;
export const FOG_DENSITY_NIGHT = 0.0055;
