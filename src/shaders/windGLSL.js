import * as THREE from 'three';

// Shared GLSL wind displacement function used by grass, 3D flowers, atlas cards,
// stems, foliage leaves, and matched by getWindJS() for butterflies & drifting petals.
export const windGLSL = /* glsl */ `
  uniform float uTime;
  uniform float uWindStrength;

  vec3 getWind(vec3 worldPos, float time, float strength) {
    // Rolling macro gusts sweeping diagonally across the meadow
    float gustPhase = worldPos.x * 0.055 + worldPos.z * 0.042 - time * 0.65;
    float gust = smoothstep(-0.2, 1.0, sin(gustPhase) * 0.5 + 0.5) * 0.9 + 0.25;
    float secondaryGust = sin(worldPos.x * 0.095 - worldPos.z * 0.068 - time * 0.42) * 0.35;

    // Gentle mid-frequency sway + quick delicate petal/tip flutter
    float wave = sin(worldPos.x * 0.26 + worldPos.z * 0.21 - time * 1.65) * 0.45;
    float flutter = sin(worldPos.x * 0.95 - worldPos.z * 0.85 + time * 3.1) * 0.14;

    float sway = (gust * 0.72 + secondaryGust + wave + flutter) * strength;

    vec3 disp;
    disp.x = sway * 0.14;
    disp.y = -min(sway * sway, 1.0) * 0.032; // slight natural arc downward
    disp.z = sway * 0.095;
    return disp;
  }
`;

// Matching JavaScript wind function for entities riding on flowers (butterflies) or drifting in wind
export function getWindJS(x, z, time, strength = 1.0) {
  const gustPhase = x * 0.055 + z * 0.042 - time * 0.65;
  const s = Math.sin(gustPhase) * 0.5 + 0.5;
  const t = Math.max(0, Math.min(1, (s - -0.2) / 1.2));
  const smooth = t * t * (3 - 2 * t);
  const gust = smooth * 0.9 + 0.25;
  const secondaryGust = Math.sin(x * 0.095 - z * 0.068 - time * 0.42) * 0.35;
  const wave = Math.sin(x * 0.26 + z * 0.21 - time * 1.65) * 0.45;
  const flutter = Math.sin(x * 0.95 - z * 0.85 + time * 3.1) * 0.14;

  const sway = (gust * 0.72 + secondaryGust + wave + flutter) * strength;
  return {
    x: sway * 0.14,
    y: -Math.min(sway * sway, 1.0) * 0.032,
    z: sway * 0.095,
  };
}

// Reusable GLSL helper to keep shaders NaN-safe in both GLSL ES 1.00 and 3.00
// so post-processing bloom never flashes black on any GPU/driver.
export const safeColorGLSL = /* glsl */ `
  vec3 safeColor(vec3 c, vec3 fallback) {
    if (!(c.r >= 0.0 && c.r <= 12.0) || !(c.g >= 0.0 && c.g <= 12.0) || !(c.b >= 0.0 && c.b <= 12.0)) {
      return fallback;
    }
    return clamp(c, vec3(0.0), vec3(4.0));
  }
`;

// Global shared wind & environment uniforms updated once per frame by GardenCanvas
export const sharedWindUniforms = {
  uTime: { value: 0 },
  uWindStrength: { value: 1.0 },
  uSunsetMix: { value: 0.0 },
  uNightMix: { value: 0.0 },
  uFogColor: { value: new THREE.Color('#efb17c') },
  uFogDensity: { value: 0.0135 },
};
