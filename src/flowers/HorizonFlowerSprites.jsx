import React, { useMemo } from 'react';
import * as THREE from 'three';
import {
  getDistanceToPath,
  getPathCenterX,
  getTerrainHeight,
  GARDEN_END_Z,
  SUN_DIRECTION,
} from '../world/PathCurve';
import { createRNG, fbm2D } from '../world/mathUtils';
import { windGLSL, safeColorGLSL, sharedWindUniforms } from '../shaders/windGLSL';
import { FLOWER_SPECIES } from './FlowerGeometries';

const spriteVertexShader = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aRot;

  varying vec3 vColor;
  varying float vFogDepth;
  varying float vRot;
  varying vec3 vWorldPos;

  ${windGLSL}

  void main() {
    vColor = aColor;
    vRot = aRot;

    vec3 worldPos = position;
    vec3 wind = getWind(position, uTime, uWindStrength * 0.7);
    worldPos += wind * 0.65;
    vWorldPos = worldPos;

    vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
    float dist = max(-mvPos.z, 1.0);
    vFogDepth = dist;

    // Gentle distance-attenuated bloom sprite size so horizon looks dense and painterly
    gl_PointSize = clamp(aSize * (220.0 / dist), 1.4, 22.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const spriteFragmentShader = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNightMix;

  varying vec3 vColor;
  varying float vFogDepth;
  varying float vRot;
  varying vec3 vWorldPos;

  ${safeColorGLSL}

  void main() {
    vec2 p = gl_PointCoord - vec2(0.5);
    float s = sin(vRot);
    float c = cos(vRot);
    p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);

    float r = length(p);
    if (r > 0.5) discard;

    float angle = atan(p.y, p.x);
    float petalEdge = 0.29 + 0.16 * cos(angle * 5.0);
    float alpha = smoothstep(petalEdge + 0.05, petalEdge - 0.07, r);
    if (alpha < 0.05) discard;

    float centerMask = smoothstep(0.16, 0.05, r);
    vec3 heartColor = mix(vec3(1.0, 0.84, 0.34), vec3(0.76, 0.86, 1.0), uNightMix);
    vec3 dayCol = mix(vColor, heartColor, centerMask * 0.65);
    vec3 nightCol = dayCol * vec3(0.32, 0.44, 0.72);
    vec3 col = mix(dayCol, nightCol, uNightMix);

    vec3 toCam = cameraPosition - vWorldPos;
    float d = max(length(toCam), 0.0001);
    vec3 viewDir = -toCam / d;
    float backDot = pow(clamp(dot(viewDir, normalize(uSunDir)), 0.0001, 1.0), 2.5);
    vec3 backCol = mix(pow(vec3(1.0, 0.78, 0.46), vec3(2.2)), pow(vec3(0.66, 0.82, 1.0), vec3(2.2)), uNightMix);
    col += col * backCol * backDot * mix(0.52, 0.42, uNightMix);

    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    col = safeColor(col, uFogColor);
    gl_FragColor = vec4(col, alpha * 0.92);
  }
`;

export function HorizonFlowerSprites({ count = 85000 }) {
  const { geometry, material } = useMemo(() => {
    const rng = createRNG(31415);

    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const rots = new Float32Array(count);

    const tmpCol = new THREE.Color();
    let placed = 0;
    let attempts = 0;

    while (placed < count && attempts < count * 3) {
      attempts++;

      const x = (rng() - 0.5) * 320;
      const z = rng() * (GARDEN_END_Z + 28) - 25;

      // Keep clear of the immediate foreground path where 3D flowers & atlas cards live
      if (Math.abs(x) < 10 && z > -5 && z < GARDEN_END_Z + 6) {
        if (getDistanceToPath(x, z) < 3.6) continue;
      }
      if (z > GARDEN_END_Z - 14 && Math.abs(x - getPathCenterX(z)) < 18) continue;

      // Sweeping natural drift color bands extending to the horizon
      const driftVal = fbm2D(x * 0.022 + 3.1, z * 0.022 + 7.4, 3);
      const spIdx = Math.floor(driftVal * FLOWER_SPECIES.length * 1.15) % FLOWER_SPECIES.length;
      const sp = FLOWER_SPECIES[spIdx];

      const y = getTerrainHeight(x, z) + 0.34 + rng() * (sp.height * 0.52);

      positions[placed * 3] = x;
      positions[placed * 3 + 1] = y;
      positions[placed * 3 + 2] = z;

      const hex = sp.palette[Math.floor(rng() * sp.palette.length)];
      tmpCol.set(hex);
      tmpCol.offsetHSL((rng() - 0.5) * 0.03, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.08);
      colors[placed * 3] = tmpCol.r;
      colors[placed * 3 + 1] = tmpCol.g;
      colors[placed * 3 + 2] = tmpCol.b;

      sizes[placed] = 0.38 + rng() * 0.42;
      rots[placed] = rng() * Math.PI * 2;
      placed++;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions.subarray(0, placed * 3), 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors.subarray(0, placed * 3), 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes.subarray(0, placed), 1));
    geo.setAttribute('aRot', new THREE.BufferAttribute(rots.subarray(0, placed), 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: spriteVertexShader,
      fragmentShader: spriteFragmentShader,
      uniforms: {
        uTime: sharedWindUniforms.uTime,
        uWindStrength: sharedWindUniforms.uWindStrength,
        uNightMix: sharedWindUniforms.uNightMix,
        uSunDir: { value: SUN_DIRECTION.clone() },
        uFogColor: sharedWindUniforms.uFogColor,
        uFogDensity: sharedWindUniforms.uFogDensity,
      },
      transparent: true,
      depthWrite: true,
      alphaTest: 0.08,
    });

    return { geometry: geo, material: mat };
  }, [count]);

  return (
    <points
      geometry={geometry}
      material={material}
      frustumCulled={false}
      name="flowers-horizon-sprites"
    />
  );
}
