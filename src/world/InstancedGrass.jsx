import React, { useMemo, useRef, useEffect } from 'react';
import * as THREE from 'three';
import {
  getDistanceToPath,
  getPathCenterX,
  getTerrainHeight,
  GARDEN_END_Z,
  VALLEY_END_Z,
  CLIFF_Z,
  SUN_DIRECTION,
} from './PathCurve';
import { createRNG, fbm2D, sanitizeNormals } from './mathUtils';
import { windGLSL, safeColorGLSL, sharedWindUniforms } from '../shaders/windGLSL';

const grassVertexShader = /* glsl */ `
  attribute float aBladeHeight;
  attribute float aColorMix;
  attribute float aPhase;

  varying float vHeight;
  varying float vColorMix;
  varying vec3 vWorldPos;
  varying float vFogDepth;

  ${windGLSL}

  void main() {
    vHeight = clamp(uv.y, 0.0, 1.0);
    vColorMix = aColorMix;

    vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
    float bend = vHeight * vHeight;
    vec3 wind = getWind(worldPos.xyz + vec3(aPhase * 0.45, 0.0, aPhase * 0.35), uTime, uWindStrength);
    worldPos.xyz += wind * (0.42 + aBladeHeight * 0.65) * bend;

    vWorldPos = worldPos.xyz;
    vec4 mvPos = viewMatrix * worldPos;
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const grassFragmentShader = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNightMix;

  varying float vHeight;
  varying float vColorMix;
  varying vec3 vWorldPos;
  varying float vFogDepth;

  ${safeColorGLSL}

  vec3 toLinear(vec3 srgb) {
    return pow(max(srgb, vec3(0.0)), vec3(2.2));
  }

  void main() {
    // Lush emerald base -> warm sunlit olive-chartreuse blades (day)
    vec3 baseDay = mix(toLinear(vec3(0.14, 0.28, 0.08)), toLinear(vec3(0.20, 0.34, 0.10)), vColorMix);
    vec3 midDay  = mix(toLinear(vec3(0.28, 0.46, 0.14)), toLinear(vec3(0.40, 0.56, 0.17)), vColorMix);
    vec3 tipDay  = mix(toLinear(vec3(0.56, 0.68, 0.22)), toLinear(vec3(0.76, 0.72, 0.28)), vColorMix);

    // Moonlit night blades: deep teal-emerald base -> silvery blue-green tips
    vec3 baseNight = mix(toLinear(vec3(0.06, 0.14, 0.12)), toLinear(vec3(0.08, 0.18, 0.16)), vColorMix);
    vec3 midNight  = mix(toLinear(vec3(0.12, 0.27, 0.24)), toLinear(vec3(0.17, 0.34, 0.30)), vColorMix);
    vec3 tipNight  = mix(toLinear(vec3(0.28, 0.47, 0.46)), toLinear(vec3(0.42, 0.58, 0.58)), vColorMix);

    vec3 baseColor = mix(baseDay, baseNight, uNightMix);
    vec3 midColor  = mix(midDay, midNight, uNightMix);
    vec3 tipColor  = mix(tipDay, tipNight, uNightMix);

    vec3 col = mix(baseColor, midColor, smoothstep(0.0, 0.52, vHeight));
    col = mix(col, tipColor, smoothstep(0.42, 1.0, vHeight));
    col *= mix(0.65, 1.12, smoothstep(0.0, 0.75, vHeight));

    // View-dependent backlit glow: warm golden sun (day) -> cool silver-blue moon (night)!
    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = max(length(toCam), 0.0001);
    vec3 viewDir = -toCam / camDist;
    float sunAlign = clamp(dot(viewDir, normalize(uSunDir)), 0.0001, 1.0);
    float backlight = pow(sunAlign, 2.8) * 0.65 + pow(sunAlign, 8.0) * 0.50;
    float rimHeight = smoothstep(0.28, 1.0, vHeight);
    vec3 glowDay = toLinear(vec3(1.0, 0.80, 0.36));
    vec3 glowNight = toLinear(vec3(0.66, 0.80, 1.0));
    vec3 glowTint = mix(glowDay, glowNight, uNightMix);
    float glowAmt = mix(0.14 + backlight * 0.92, 0.08 + backlight * 0.68, uNightMix);
    col += glowTint * rimHeight * glowAmt;

    // Matching exponential haze fog (peach-gold day / indigo-blue night)
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    col = safeColor(col, midColor);
    gl_FragColor = vec4(col, 1.0);
  }
`;

// Build a 3-blade curved grass TUFT in one BufferGeometry so EVERY instance renders
// 3 overlapping blades at once — 3x lusher carpet across every quality preset!
function createGrassTuftGeometry() {
  const geo = new THREE.BufferGeometry();
  const segs = 3;
  const positions = [];
  const uvs = [];
  const indices = [];

  const blades = [
    { ox: 0.0, oz: 0.0, rot: 0.0, h: 0.52, w: 0.025, arch: 0.09 },
    { ox: -0.055, oz: 0.035, rot: 2.05, h: 0.44, w: 0.022, arch: 0.11 },
    { ox: 0.055, oz: -0.03, rot: -2.1, h: 0.48, w: 0.023, arch: 0.095 },
  ];

  let vOffset = 0;
  for (const b of blades) {
    const cs = Math.cos(b.rot);
    const sn = Math.sin(b.rot);
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const halfW = (1 - t * t * 0.9) * b.w;
      const y = t * b.h;
      const zCurve = t * t * b.arch;
      if (s < segs) {
        const lx1 = -halfW;
        const lx2 = halfW;
        positions.push(
          b.ox + lx1 * cs - zCurve * sn, y, b.oz + lx1 * sn + zCurve * cs,
          b.ox + lx2 * cs - zCurve * sn, y, b.oz + lx2 * sn + zCurve * cs
        );
        uvs.push(0, t, 1, t);
      } else {
        const tipZ = zCurve + 0.014;
        positions.push(b.ox - tipZ * sn, y, b.oz + tipZ * cs);
        uvs.push(0.5, 1);
      }
    }

    for (let s = 0; s < segs - 1; s++) {
      const i0 = vOffset + s * 2;
      indices.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
    }
    const last = vOffset + (segs - 1) * 2;
    indices.push(last, last + 1, last + 2);
    vOffset += segs * 2 + 1;
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  sanitizeNormals(geo, 0, 1, 0);
  return geo;
}

export function InstancedGrass({ count = 40000 }) {
  const meshRef = useRef();

  // Because each instance is a 3-blade tuft, target ~54% of blade count as tufts
  // so the entire 700m Flower Garden + Valley banks + Cliff ridge stay lush!
  const tuftCount = Math.max(18000, Math.round(count * 0.54));

  const { geometry, material, matrices, actualCount } = useMemo(() => {
    const rng = createRNG(1337);
    const tuftGeo = createGrassTuftGeometry();

    const matArr = new Float32Array(tuftCount * 16);
    const hArr = new Float32Array(tuftCount);
    const cArr = new Float32Array(tuftCount);
    const pArr = new Float32Array(tuftCount);

    const dummy = new THREE.Object3D();
    let placed = 0;
    let attempts = 0;
    const maxAttempts = tuftCount * 4;

    while (placed < tuftCount && attempts < maxAttempts) {
      attempts++;

      const band = rng();
      let x;
      let z;
      if (band < 0.62) {
        // Thick carpet hugging the entire 250m Flower Garden corridor
        z = rng() * (GARDEN_END_Z + 14) - 8;
        const centerX = getPathCenterX(z);
        const side = rng() < 0.5 ? -1 : 1;
        const spread = Math.pow(rng(), 1.48) * 18;
        x = centerX + side * spread;
      } else if (band < 0.74) {
        // Seamless Flower Garden meadow fadeout into mid-field blooms
        z = rng() * (GARDEN_END_Z + 22) - 18;
        x = (rng() - 0.5) * 90;
      } else if (band < 0.92) {
        // Lush riverbank grass tufts framing the 330m Sunset Mountain Valley (skip river channel!)
        z = GARDEN_END_Z - 6 + rng() * (VALLEY_END_Z - GARDEN_END_Z + 16);
        const centerX = getPathCenterX(z);
        const side = rng() < 0.5 ? -1 : 1;
        x = centerX + side * (4.7 + Math.pow(rng(), 1.2) * 14.5);
      } else {
        // Trailing ridge grass climbing toward the Cliffside Bench (stop before bench clearing)
        z = VALLEY_END_Z - 4 + rng() * (CLIFF_Z - VALLEY_END_Z - 2);
        const centerX = getPathCenterX(z);
        const side = rng() < 0.5 ? -1 : 1;
        x = centerX + side * (0.65 + Math.pow(rng(), 1.3) * 12.0);
      }

      // Never poke grass through the Valley river water or right onto the Cliffside Bench
      if (z > GARDEN_END_Z - 12 && z < VALLEY_END_Z + 12) {
        if (Math.abs(x - getPathCenterX(z)) < 4.55) continue;
      }
      if (z > CLIFF_Z - 4 && Math.abs(x) < 2.8) continue;

      const dPath = getDistanceToPath(x, z);
      // Soft mossy trail breathing room — never harsh bald dirt stripes
      if (z < GARDEN_END_Z && dPath < 0.34) continue;
      if (z < GARDEN_END_Z && dPath < 0.56 && rng() < 0.45) continue;

      const y = getTerrainHeight(x, z);
      const patch = fbm2D(x * 0.1, z * 0.1, 2);

      const scaleY = (0.58 + rng() * 0.72) * (0.78 + patch * 0.42) * (dPath < 0.75 ? 0.65 : 1.0);
      const scaleW = 0.85 + rng() * 0.62;

      dummy.position.set(x, y - 0.02, z);
      dummy.rotation.set(
        (rng() - 0.5) * 0.22,
        rng() * Math.PI * 2,
        (rng() - 0.5) * 0.14
      );
      dummy.scale.set(scaleW, scaleY, scaleW);
      dummy.updateMatrix();
      dummy.matrix.toArray(matArr, placed * 16);

      hArr[placed] = scaleY;
      cArr[placed] = Math.max(0, Math.min(1, patch * 0.8 + rng() * 0.35));
      pArr[placed] = rng() * 6.28318;
      placed++;
    }

    const mat = new THREE.ShaderMaterial({
      vertexShader: grassVertexShader,
      fragmentShader: grassFragmentShader,
      uniforms: {
        uTime: sharedWindUniforms.uTime,
        uWindStrength: sharedWindUniforms.uWindStrength,
        uNightMix: sharedWindUniforms.uNightMix,
        uSunDir: { value: SUN_DIRECTION.clone() },
        uFogColor: sharedWindUniforms.uFogColor,
        uFogDensity: sharedWindUniforms.uFogDensity,
      },
      side: THREE.DoubleSide,
    });

    tuftGeo.setAttribute('aBladeHeight', new THREE.InstancedBufferAttribute(hArr.subarray(0, placed), 1));
    tuftGeo.setAttribute('aColorMix', new THREE.InstancedBufferAttribute(cArr.subarray(0, placed), 1));
    tuftGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(pArr.subarray(0, placed), 1));

    return { geometry: tuftGeo, material: mat, matrices: matArr, actualCount: placed };
  }, [tuftCount]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    mesh.instanceMatrix.array.set(matrices.subarray(0, actualCount * 16));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [matrices, actualCount]);

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, actualCount]}
      frustumCulled={false}
      name="instanced-grass"
    />
  );
}
