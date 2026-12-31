import React, { useMemo, useRef, useEffect } from 'react';
import * as THREE from 'three';
import {
  getDistanceToPath,
  getPathCenterX,
  getTerrainHeight,
  GARDEN_END_Z,
  VALLEY_END_Z,
  SUN_DIRECTION,
} from './PathCurve';
import { createRNG, fbm2D, sanitizeNormals } from './mathUtils';
import { windGLSL, safeColorGLSL, sharedWindUniforms } from '../shaders/windGLSL';

// Delicate slender meadow foliage spray (replaces chunky broad fans!)
function createLeafTuftTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  const leaves = [
    { angle: -0.78, len: 165, width: 15, c1: '#233f15', c2: '#466c26' },
    { angle: -0.45, len: 205, width: 16, c1: '#264417', c2: '#4d7429' },
    { angle: -0.18, len: 222, width: 14, c1: '#2a4a1a', c2: '#557d2c' },
    { angle: 0.06, len: 218, width: 15, c1: '#254316', c2: '#4d7429' },
    { angle: 0.34, len: 196, width: 16, c1: '#294819', c2: '#52782b' },
    { angle: 0.68, len: 158, width: 14, c1: '#223c14', c2: '#446825' },
  ];

  leaves.forEach((lf) => {
    ctx.save();
    ctx.translate(128, 252);
    ctx.rotate(lf.angle);

    const grad = ctx.createLinearGradient(0, 0, 0, -lf.len);
    grad.addColorStop(0, lf.c1);
    grad.addColorStop(0.7, lf.c2);
    grad.addColorStop(1, '#79993c');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-lf.width, -lf.len * 0.25, -lf.width * 0.65, -lf.len * 0.72, 0, -lf.len);
    ctx.bezierCurveTo(lf.width * 0.65, -lf.len * 0.72, lf.width, -lf.len * 0.25, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const foliageVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vFogDepth;

  ${windGLSL}

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
    float bend = uv.y * uv.y;
    vec3 wind = getWind(worldPos.xyz, uTime, uWindStrength * 0.85);
    worldPos.xyz += wind * bend;
    vWorldPos = worldPos.xyz;
    vec4 mvPos = viewMatrix * worldPos;
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const foliageFragmentShader = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNightMix;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vFogDepth;

  ${safeColorGLSL}

  vec3 toLinear(vec3 srgb) {
    return pow(max(srgb, vec3(0.0)), vec3(2.2));
  }

  void main() {
    vec4 tex = texture2D(uMap, vUv);
    if (tex.a < 0.36) discard;

    // Texture is SRGBColorSpace so Three.js auto-decodes sRGB -> linear
    vec3 dayCol = tex.rgb * mix(0.65, 1.15, vUv.y);
    vec3 nightCol = tex.rgb * vec3(0.32, 0.50, 0.72) * mix(0.62, 1.15, vUv.y);
    vec3 col = mix(dayCol, nightCol, uNightMix);

    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = max(length(toCam), 0.0001);
    vec3 viewDir = -toCam / camDist;
    float sunAlign = clamp(dot(viewDir, normalize(uSunDir)), 0.0001, 1.0);
    vec3 glowTint = mix(toLinear(vec3(0.98, 0.78, 0.36)), toLinear(vec3(0.62, 0.78, 1.0)), uNightMix);
    col += glowTint * pow(sunAlign, 3.0) * mix(0.35, 0.24, uNightMix) * vUv.y;

    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    col = safeColor(col, toLinear(vec3(0.2, 0.35, 0.12)));
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function FoliageLeaves({ count = 5500 }) {
  const meshRef = useRef();

  const { geometry, material, matrices, actualCount } = useMemo(() => {
    const rng = createRNG(8088);
    const texture = createLeafTuftTexture();

    const geo = new THREE.BufferGeometry();
    const w = 0.22;
    const h = 0.28;
    const positions = new Float32Array([
      -w, 0, 0, w, 0, 0, -w, h, 0.04, w, h, 0.04,
      -w * 0.25, 0, -w * 0.96, w * 0.25, 0, w * 0.96,
      -w * 0.25, h, -w * 0.96 + 0.04, w * 0.25, h, w * 0.96 + 0.04,
    ]);
    const uvs = new Float32Array([
      0, 0, 1, 0, 0, 1, 1, 1,
      0, 0, 1, 0, 0, 1, 1, 1,
    ]);
    const indices = [0, 1, 2, 1, 3, 2, 4, 5, 6, 5, 7, 6];
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    sanitizeNormals(geo, 0, 1, 0);

    const matArr = new Float32Array(count * 16);
    const dummy = new THREE.Object3D();
    let placed = 0;
    let attempts = 0;

    while (placed < count && attempts < count * 4) {
      attempts++;
      const isValleyBank = rng() > 0.78;
      const z = isValleyBank
        ? GARDEN_END_Z - 6 + rng() * (VALLEY_END_Z - GARDEN_END_Z + 10)
        : rng() * (GARDEN_END_Z + 12) - 6;
      const centerX = getPathCenterX(z);
      const side = rng() < 0.5 ? -1 : 1;
      const spread = isValleyBank
        ? 5.0 + Math.pow(rng(), 1.25) * 13
        : 0.52 + Math.pow(rng(), 1.4) * 18;
      const x = centerX + side * spread;

      if (z > GARDEN_END_Z - 12 && Math.abs(x - centerX) < 4.9) continue;
      if (z < GARDEN_END_Z && getDistanceToPath(x, z) < 0.48) continue;

      const patch = fbm2D(x * 0.12, z * 0.12, 2);
      if (patch < 0.25 && rng() < 0.5) continue;

      const y = getTerrainHeight(x, z);
      const scale = 0.72 + rng() * 0.75;

      dummy.position.set(x, y - 0.03, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.12);
      dummy.scale.set(scale, scale * (0.85 + rng() * 0.35), scale);
      dummy.updateMatrix();
      dummy.matrix.toArray(matArr, placed * 16);
      placed++;
    }

    const mat = new THREE.ShaderMaterial({
      vertexShader: foliageVertexShader,
      fragmentShader: foliageFragmentShader,
      uniforms: {
        uMap: { value: texture },
        uTime: sharedWindUniforms.uTime,
        uWindStrength: sharedWindUniforms.uWindStrength,
        uNightMix: sharedWindUniforms.uNightMix,
        uSunDir: { value: SUN_DIRECTION.clone() },
        uFogColor: sharedWindUniforms.uFogColor,
        uFogDensity: sharedWindUniforms.uFogDensity,
      },
      side: THREE.DoubleSide,
    });

    return { geometry: geo, material: mat, matrices: matArr, actualCount: placed };
  }, [count]);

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
      name="foliage-leaves"
    />
  );
}
