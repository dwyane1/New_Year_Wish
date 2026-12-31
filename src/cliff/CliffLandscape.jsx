import React, { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createRNG, fbm2D, sanitizeNormals } from '../world/mathUtils';
import { sharedWindUniforms, safeColorGLSL } from '../shaders/windGLSL';

// Soft billowing drifting cloud sea layers curling between the canyon ridges
const cloudVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const cloudFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uSpeed;
  uniform vec3 uBaseCol;
  uniform vec3 uRimCol;
  varying vec2 vUv;

  ${safeColorGLSL}

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = p * 2.05 + vec2(9.2, 5.1);
      a *= 0.5;
    }
    return v;
  }

  vec3 toLinear(vec3 s) { return pow(max(s, vec3(0.0)), vec3(2.2)); }

  void main() {
    // Work in UV space so the billowing cloud sea renders identically at ANY world Z offset!
    vec2 uv = (vUv - 0.5) * vec2(4.2, 2.4) + vec2(uTime * uSpeed, -uTime * uSpeed * 0.55);
    float c1 = fbm(uv);
    float c2 = fbm(uv * 2.1 + vec2(4.2, 1.7));
    float billow = smoothstep(0.30, 0.78, c1 * 0.68 + c2 * 0.42);

    float edgeFade = smoothstep(0.52, 0.16, length(vUv - vec2(0.5, 0.5)));
    float nearFade = smoothstep(0.0, 0.24, 1.0 - vUv.y);

    vec3 col = mix(toLinear(uBaseCol), toLinear(uRimCol), smoothstep(0.28, 0.85, c2));
    // Subtle moonlit silver-pearl crest along left-center sky glow
    float moonKiss = exp(-abs(vUv.x - 0.44) * 4.5) * c2;
    col += toLinear(vec3(0.52, 0.68, 0.96)) * moonKiss * 0.34;

    float alpha = billow * edgeFade * nearFade * uOpacity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(safeColor(col, toLinear(uBaseCol)), alpha);
  }
`;

// Twinkling distant valley hamlet lights shader
const lightVertexShader = /* glsl */ `
  attribute float aPhase;
  attribute float aSize;
  uniform float uTime;
  varying float vTwinkle;
  void main() {
    vTwinkle = 0.55 + 0.45 * sin(uTime * (1.2 + aPhase * 1.4) + aPhase * 42.0);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * (240.0 / max(-mv.z, 1.0)), 1.5, 6.5);
    gl_Position = projectionMatrix * mv;
  }
`;

const lightFragmentShader = /* glsl */ `
  varying float vTwinkle;
  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float g = smoothstep(0.5, 0.05, d);
    gl_FragColor = vec4(vec3(1.0, 0.84, 0.52) * (0.7 + vTwinkle * 0.7), g * g * vTwinkle * 0.9);
  }
`;

// Painted soft pine/cedar silhouette texture matching the painted sakura aesthetic
function createPineTreeTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 512;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, 256, 512);

  // Tapered trunk
  ctx.fillStyle = '#181924';
  ctx.fillRect(119, 120, 18, 392);

  // Layered soft organic feathery cedar boughs
  const rng = createRNG(5522);
  for (let tier = 0; tier < 15; tier++) {
    const t = tier / 14;
    const cy = 62 + t * 340;
    const halfW = 18 + Math.pow(t, 0.85) * 98;
    const needles = 16 + Math.floor(t * 22);
    for (let k = 0; k < needles; k++) {
      const f = (k / (needles - 1)) * 2 - 1;
      const bx = 128 + f * halfW;
      const by = cy + Math.abs(f) * 26 + (rng() - 0.5) * 18;
      const r = 10 + rng() * 16;
      ctx.fillStyle = rng() < 0.5 ? '#162736' : '#1e3346';
      ctx.globalAlpha = 0.88;
      ctx.beginPath();
      ctx.ellipse(bx, by, r * 1.1, r * 0.65, f * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Graceful tapered TubeGeometry helper (indexes directly by tubular segment — ZERO gaps or kinks!)
function buildTaperedBranch(curve, tubularSegs, radiusStart, radiusEnd, radialSegs = 9) {
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
  const pos = geo.attributes.position;
  for (let s = 0; s <= tubularSegs; s++) {
    const t = s / tubularSegs;
    const center = curve.getPointAt(t);
    const radius = radiusStart * (1 - t) + radiusEnd * t;
    for (let r = 0; r <= radialSegs; r++) {
      const idx = s * (radialSegs + 1) + r;
      pos.setXYZ(
        idx,
        center.x + (pos.getX(idx) - center.x) * radius,
        center.y + (pos.getY(idx) - center.y) * radius,
        center.z + (pos.getZ(idx) - center.z) * radius
      );
    }
  }
  geo.computeVertexNormals();
  return geo;
}

// Painted glowing pink sakura blossom cluster texture for the framing cliffside tree
function createSakuraClusterTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  const rng = createRNG(7741);
  for (let i = 0; i < 42; i++) {
    const x = 128 + (rng() - 0.5) * 155;
    const y = 128 + (rng() - 0.5) * 145;
    const dist = Math.hypot(x - 128, y - 128);
    if (dist > 105) continue;

    const r = 10 + rng() * 14;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng() * Math.PI * 2);
    const tone = rng();
    ctx.fillStyle = tone < 0.35 ? '#f5b8d1' : tone < 0.7 ? '#e594ba' : '#ffd8e8';
    ctx.globalAlpha = 0.78 + rng() * 0.22;
    for (let p = 0; p < 5; p++) {
      ctx.rotate((Math.PI * 2) / 5);
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.52, r * 0.36, r * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffe5b4';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Procedural subtle winding sakura petals drifting across the cliff edge
const petalVertexShader = /* glsl */ `
  attribute float aPhase;
  uniform float uTime;
  void main() {
    vec3 p = position;
    float t = uTime * 0.32 + aPhase * 10.0;
    p.x += mod(t * 2.1, 20.0) - 10.0;
    p.y -= mod(t * 1.15, 7.5);
    if (p.y < 0.2) p.y += 7.5;
    p.x += sin(uTime * 1.2 + aPhase * 15.0) * 0.45;
    p.z += cos(uTime * 0.9 + aPhase * 11.0) * 0.35;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = clamp(24.0 / max(-mv.z, 1.0), 1.6, 5.5);
    gl_Position = projectionMatrix * mv;
  }
`;

const petalFragmentShader = /* glsl */ `
  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    c.x *= 1.35;
    float d = length(c);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.1, d);
    gl_FragColor = vec4(vec3(0.95, 0.72, 0.84), a * 0.78);
  }
`;

// Sculpted multi-layer atmospheric mountain ridge shader with soft moonlight rim crest
const mountainVertexShader = /* glsl */ `
  attribute float aYNorm;
  varying float vYNorm;
  varying vec3 vWorldPos;
  void main() {
    vYNorm = aYNorm;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const mountainFragmentShader = /* glsl */ `
  uniform vec3 uBaseCol;
  uniform vec3 uMistCol;
  uniform vec3 uRimCol;
  varying float vYNorm;
  varying vec3 vWorldPos;

  vec3 toLinear(vec3 s) { return pow(max(s, vec3(0.0)), vec3(2.2)); }

  void main() {
    // Rich luminous twilight-blue silhouette melting DOWN into soft silver-blue canyon mist (never pitch black!)
    float heightMix = smoothstep(0.32, 0.92, clamp(vYNorm, 0.0, 1.0));
    vec3 col = mix(toLinear(uMistCol), toLinear(uBaseCol), heightMix);
    // Soft moonlit silver-blue rim tracing the upper mountain ridges
    float rim = smoothstep(0.76, 1.0, vYNorm);
    float moonSide = smoothstep(75.0, -55.0, vWorldPos.x);
    col += toLinear(uRimCol) * rim * (0.28 + 0.50 * moonSide);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function CliffLandscape({ standalone = true }) {
  const grassRef = useRef();
  const petalRef = useRef();
  const stemRef = useRef();
  const treeRef = useRef();

  // 1) Main sculpted cliff promontory, stepping stones, dense swaying grass & real multi-petal wildflowers
  const {
    cliffGeo,
    cliffMat,
    grassGeo,
    grassMat,
    grassMatrices,
    grassCount,
    flowerPetalGeo,
    flowerPetalMat,
    flowerMatrices,
    flowerColors,
    flowerCount,
    rockConfigs,
    steppingStones,
  } = useMemo(() => {
    const rng = createRNG(202709);

    const geo = new THREE.PlaneGeometry(38, 24, 96, 68);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);

    const deepMoss = new THREE.Color('#1d3524');
    const lushTurf = new THREE.Color('#2d5336');
    const warmPath = new THREE.Color('#3b463d');
    const rockUpper = new THREE.Color('#2c334a');
    const rockStrata = new THREE.Color('#181d30');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i) + 1.8;
      pos.setZ(i, z);

      const edgeNoise = fbm2D(x * 0.22 + 3.1, 1.7, 3) * 1.4 - 0.7;
      const cliffEdgeZ = 5.45 - x * x * 0.02 + edgeNoise;

      let y = 0;
      const n = fbm2D(x * 0.16, z * 0.16, 3);
      if (z <= cliffEdgeZ) {
        const benchFlat = Math.min(1, Math.max(0, (Math.hypot(x * 0.55, z - 2.3) - 1.75) / 3.4));
        y = (n - 0.45) * 0.55 * benchFlat;
        const lip = Math.max(0, 1 - (cliffEdgeZ - z) / 1.0);
        y -= lip * lip * 0.24;
        tmp.copy(deepMoss).lerp(lushTurf, Math.max(0, Math.min(1, n * 1.2)));
        // Soft natural path leading from behind camera right up to the bench
        const pathDist = Math.abs(x + Math.sin(z * 0.45) * 0.28);
        if (z < 2.9 && pathDist < 0.85) {
          tmp.lerp(warmPath, (1 - pathDist / 0.85) * 0.55);
        }
      } else {
        const drop = z - cliffEdgeZ;
        const strata = Math.sin(drop * 2.4 + fbm2D(x * 0.35, z * 0.2, 2) * 3.0) * 0.28;
        const crag = (fbm2D(x * 0.45 + 8, z * 0.45, 3) - 0.5) * 2.1;
        y = -0.24 - Math.pow(drop, 1.7) * 3.0 + strata + crag * Math.min(1, drop * 0.4);
        tmp.copy(rockUpper).lerp(rockStrata, Math.min(1, drop / 5.2));
      }

      pos.setY(i, y);
      cols[i * 3] = tmp.r;
      cols[i * 3 + 1] = tmp.g;
      cols[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    sanitizeNormals(geo, 0, 1, 0);

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
    });

    // Dense curved 3-blade moonlit grass tufts swaying in unison via onBeforeCompile!
    const gGeo = new THREE.BufferGeometry();
    const gPos = [];
    const gUvs = [];
    const gIdx = [];
    const blades = [
      { ox: 0, oz: 0, rot: 0, h: 0.48, w: 0.024 },
      { ox: -0.055, oz: 0.032, rot: 2.1, h: 0.39, w: 0.02 },
      { ox: 0.055, oz: -0.032, rot: -2.05, h: 0.44, w: 0.022 },
    ];
    let vo = 0;
    for (const b of blades) {
      const c = Math.cos(b.rot);
      const s = Math.sin(b.rot);
      for (let st = 0; st <= 2; st++) {
        const t = st / 2;
        const hw = (1 - t * 0.88) * b.w;
        const y = t * b.h;
        const zc = t * t * 0.09;
        if (st < 2) {
          gPos.push(
            b.ox - hw * c - zc * s, y, b.oz - hw * s + zc * c,
            b.ox + hw * c - zc * s, y, b.oz + hw * s + zc * c
          );
          gUvs.push(0, t, 1, t);
        } else {
          gPos.push(b.ox - zc * s, y, b.oz + zc * c);
          gUvs.push(0.5, 1);
        }
      }
      gIdx.push(vo, vo + 1, vo + 2, vo + 1, vo + 3, vo + 2, vo + 2, vo + 3, vo + 4);
      vo += 5;
    }
    gGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
    gGeo.setAttribute('uv', new THREE.Float32BufferAttribute(gUvs, 2));
    gGeo.setIndex(gIdx);
    gGeo.computeVertexNormals();
    sanitizeNormals(gGeo);

    const gMax = 2900;
    const gMatArr = new Float32Array(gMax * 16);
    const dummy = new THREE.Object3D();
    let gPlaced = 0;
    for (let k = 0; k < 6200 && gPlaced < gMax; k++) {
      const x = (rng() - 0.5) * 24;
      const z = -5.5 + rng() * 10.8;
      const edgeZ = 5.15 - x * x * 0.02 + (fbm2D(x * 0.22 + 3.1, 1.7, 3) * 1.4 - 0.7);
      if (z > edgeZ - 0.18) continue;
      // Clean seating clear patch under the bench & narrow stepping-stone approach
      if (Math.abs(x) < 1.05 && z > 2.15 && z < 3.45) continue;
      if (Math.abs(x + Math.sin(z * 0.45) * 0.28) < 0.42 && z < 2.3) continue;

      const n = fbm2D(x * 0.16, z * 0.16, 3);
      const benchFlat = Math.min(1, Math.max(0, (Math.hypot(x * 0.55, z - 2.3) - 1.75) / 3.4));
      const y = (n - 0.45) * 0.55 * benchFlat - 0.02;

      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const sc = 0.65 + rng() * 0.75;
      dummy.scale.set(sc, sc * (0.72 + rng() * 0.58), sc);
      dummy.updateMatrix();
      dummy.matrix.toArray(gMatArr, gPlaced * 16);
      gPlaced++;
    }

    const gMat = new THREE.MeshStandardMaterial({
      color: '#4f8572',
      emissive: '#1e3a46',
      emissiveIntensity: 0.72,
      roughness: 0.8,
      side: THREE.DoubleSide,
    });
    gMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = sharedWindUniforms.uTime;
      shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 wpGrass = instanceMatrix * vec4(position, 1.0);
         float bend = uv.y * uv.y;
         float gust = sin(wpGrass.x * 0.35 + wpGrass.z * 0.25 - uTime * 1.1) * 0.085 + sin(wpGrass.x * 0.9 - uTime * 2.2) * 0.028;
         transformed.x += gust * bend;
         transformed.z += gust * 0.6 * bend;`
      );
    };

    // Real 6-petal star-blossom cliff wildflowers (far lovelier than low-poly blobs!)
    const fPos = [];
    const fUvs = [];
    const fIdx = [];
    const petals = 6;
    let fo = 0;
    for (let p = 0; p < petals; p++) {
      const a = (p / petals) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const px = -sa;
      const pz = ca;
      const len = 0.085;
      const wid = 0.032;
      fPos.push(
        0, 0.008, 0,
        ca * len * 0.55 + px * wid, 0.022, sa * len * 0.55 + pz * wid,
        ca * len * 0.55 - px * wid, 0.022, sa * len * 0.55 - pz * wid,
        ca * len, 0.012, sa * len
      );
      fUvs.push(0.5, 0, 1, 0.5, 0, 0.5, 0.5, 1);
      fIdx.push(fo, fo + 1, fo + 2, fo + 1, fo + 3, fo + 2);
      fo += 4;
    }
    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
    fGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUvs, 2));
    fGeo.setIndex(fIdx);
    fGeo.computeVertexNormals();
    sanitizeNormals(fGeo);

    const fMax = 380;
    const fMatArr = new Float32Array(fMax * 16);
    const fColArr = new Float32Array(fMax * 3);
    const palette = ['#f7b4cd', '#ccb2ff', '#ffe28f', '#fff7eb', '#a6d0ff', '#ffa68f'];
    let fPlaced = 0;
    for (let k = 0; k < 1800 && fPlaced < fMax; k++) {
      const x = (rng() - 0.5) * 18;
      const z = -2.5 + rng() * 7.8;
      const edgeZ = 5.05 - x * x * 0.02 + (fbm2D(x * 0.22 + 3.1, 1.7, 3) * 1.4 - 0.7);
      if (z > edgeZ - 0.25) continue;
      if (Math.abs(x) < 1.15 && z > 2.15 && z < 3.45) continue;
      if (Math.abs(x + Math.sin(z * 0.45) * 0.28) < 0.48 && z < 2.3) continue;

      const n = fbm2D(x * 0.16, z * 0.16, 3);
      const benchFlat = Math.min(1, Math.max(0, (Math.hypot(x * 0.55, z - 2.3) - 1.75) / 3.4));
      const y = (n - 0.45) * 0.55 * benchFlat + 0.18 + rng() * 0.22;

      dummy.position.set(x, y, z);
      dummy.rotation.set((rng() - 0.5) * 0.42, rng() * Math.PI * 2, (rng() - 0.5) * 0.42);
      dummy.scale.setScalar(0.75 + rng() * 0.85);
      dummy.updateMatrix();
      dummy.matrix.toArray(fMatArr, fPlaced * 16);

      tmp.set(palette[Math.floor(rng() * palette.length)]);
      tmp.toArray(fColArr, fPlaced * 3);
      fPlaced++;
    }

    const fMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#342c4c',
      emissiveIntensity: 0.42,
      roughness: 0.48,
      side: THREE.DoubleSide,
    });

    // Sculpted layered cliff-rim boulder clusters (craggy angular slate strata)
    const rocks = [
      { pos: [-2.45, -0.05, 4.15], scale: [0.78, 0.34, 0.55], rot: [0.1, 0.4, -0.08] },
      { pos: [-2.95, -0.1, 3.65], scale: [0.46, 0.26, 0.4], rot: [0.05, 1.2, 0.12] },
      { pos: [2.65, -0.04, 3.95], scale: [0.92, 0.42, 0.62], rot: [-0.08, -0.5, 0.06] },
      { pos: [3.25, -0.12, 3.35], scale: [0.5, 0.28, 0.45], rot: [0.08, 0.9, -0.05] },
      { pos: [1.82, -0.08, 4.5], scale: [0.4, 0.22, 0.34], rot: [0.04, 2.1, 0.0] },
      { pos: [-1.72, -0.1, 4.6], scale: [0.38, 0.19, 0.32], rot: [-0.04, 0.7, 0.05] },
    ];

    // Delicate mossy stone stepping path curving gently up to the bench
    const steps = [
      { pos: [-0.14, 0.015, 0.2], scale: [0.34, 0.05, 0.24], rot: 0.15 },
      { pos: [0.12, 0.015, 0.78], scale: [0.38, 0.05, 0.26], rot: -0.12 },
      { pos: [-0.08, 0.015, 1.38], scale: [0.36, 0.05, 0.25], rot: 0.08 },
      { pos: [0.04, 0.015, 1.98], scale: [0.4, 0.05, 0.27], rot: -0.05 },
    ];

    return {
      cliffGeo: geo,
      cliffMat: mat,
      grassGeo: gGeo,
      grassMat: gMat,
      grassMatrices: gMatArr,
      grassCount: gPlaced,
      flowerPetalGeo: fGeo,
      flowerPetalMat: fMat,
      flowerMatrices: fMatArr,
      flowerColors: fColArr,
      flowerCount: fPlaced,
      rockConfigs: rocks,
      steppingStones: steps,
    };
  }, []);

  useEffect(() => {
    if (grassRef.current) {
      grassRef.current.instanceMatrix.array.set(grassMatrices.subarray(0, grassCount * 16));
      grassRef.current.instanceMatrix.needsUpdate = true;
    }
    if (petalRef.current) {
      petalRef.current.instanceMatrix.array.set(flowerMatrices.subarray(0, flowerCount * 16));
      petalRef.current.instanceMatrix.needsUpdate = true;
      const c = new THREE.Color();
      for (let i = 0; i < flowerCount; i++) {
        c.fromArray(flowerColors, i * 3);
        petalRef.current.setColorAt(i, c);
      }
      if (petalRef.current.instanceColor) petalRef.current.instanceColor.needsUpdate = true;
    }
  }, [grassMatrices, grassCount, flowerMatrices, flowerColors, flowerCount]);

  // 2) Graceful seamless sakura tree framing upper-right edge (tucked below top-right controls!)
  const { trunkGeo, branchGeo, subBranchGeo, sakuraTex, pineTex, sakuraClusters } = useMemo(() => {
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.5, -0.35, 3.0),
      new THREE.Vector3(-4.2, 0.95, 2.95),
      new THREE.Vector3(-3.65, 2.15, 2.88),
      new THREE.Vector3(-2.75, 2.95, 2.9),
      new THREE.Vector3(-1.95, 3.2, 2.95),
    ]);
    const tGeo = buildTaperedBranch(trunkCurve, 28, 0.16, 0.032, 10);

    const bCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.8, 1.85, 2.9),
      new THREE.Vector3(-4.45, 2.48, 2.75),
      new THREE.Vector3(-5.15, 2.85, 2.65),
    ]);
    const bGeo = buildTaperedBranch(bCurve, 16, 0.075, 0.02, 8);

    const sCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.1, 2.65, 2.9),
      new THREE.Vector3(-2.65, 3.25, 2.92),
      new THREE.Vector3(-2.05, 3.55, 2.94),
    ]);
    const sGeo = buildTaperedBranch(sCurve, 14, 0.052, 0.016, 8);

    const tex = createSakuraClusterTexture();
    const pTex = createPineTreeTexture();
    const clusters = [
      { pos: [-2.05, 3.25, 2.95], scale: [1.65, 1.35, 1] },
      { pos: [-2.85, 3.05, 2.85], scale: [2.05, 1.65, 1] },
      { pos: [-3.95, 2.85, 2.8], scale: [2.35, 1.85, 1] },
      { pos: [-4.9, 2.95, 2.68], scale: [2.05, 1.65, 1] },
      { pos: [-3.45, 2.45, 3.0], scale: [1.55, 1.25, 1] },
    ];
    return {
      trunkGeo: tGeo,
      branchGeo: bGeo,
      subBranchGeo: sGeo,
      sakuraTex: tex,
      pineTex: pTex,
      sakuraClusters: clusters,
    };
  }, []);

  // 3) 4 layered atmospheric mountain ridges extending deep into the valley (ZERO straight bottom seam!)
  const mountainRanges = useMemo(() => {
    const buildRange = (radiusZ, width, maxH, seed, baseCol, mistCol, rimCol, baseOffsetY) => {
      const geo = new THREE.PlaneGeometry(width, 46, 140, 18);
      const p = geo.attributes.position;
      const yNormArr = new Float32Array(p.count);

      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const yNorm = (p.getY(i) + 23) / 46; // 0 deep base -> 1 ridge peak
        yNormArr[i] = yNorm;

        const ridge =
          fbm2D(x * 0.012 + seed, seed * 0.7, 4) * 1.12 +
          Math.pow(fbm2D(x * 0.028 + seed * 1.9, seed * 1.3, 3), 1.35) * 0.85;
        const valleyDip = 0.34 + 0.66 * Math.min(1, Math.abs(x) / (width * 0.32));
        // Anchor bottom deep below horizon (-34) so mountains melt smoothly down behind the cliff!
        const peakY = maxH * ridge * valleyDip + baseOffsetY;
        const h = -34 + (peakY + 34) * yNorm;
        p.setY(i, h);
        p.setZ(i, -(x * x) / (radiusZ * 4.5));
      }
      geo.setAttribute('aYNorm', new THREE.BufferAttribute(yNormArr, 1));
      geo.computeVertexNormals();
      sanitizeNormals(geo);

      const mat = new THREE.ShaderMaterial({
        vertexShader: mountainVertexShader,
        fragmentShader: mountainFragmentShader,
        uniforms: {
          uBaseCol: { value: new THREE.Color(baseCol) },
          uMistCol: { value: new THREE.Color(mistCol) },
          uRimCol: { value: new THREE.Color(rimCol) },
        },
        side: THREE.DoubleSide,
      });
      return { geo, mat, z: radiusZ };
    };

    return [
      buildRange(58, 220, 20, 1.4, '#1f335c', '#45649c', '#7fa2db', -6.5),
      buildRange(96, 300, 30, 5.8, '#283f70', '#5473ab', '#92b2e6', -6.0),
      buildRange(148, 400, 40, 11.2, '#324d85', '#6886ba', '#a8c2ec', -5.5),
      buildRange(215, 500, 50, 19.7, '#3d5c96', '#7a96c7', '#bed0f0', -5.0),
    ];
  }, []);

  // 4) Delicate winding silver-blue canyon river glistening in the moonlight
  const riverGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-12, -2.5, 16),
      new THREE.Vector3(7, -2.5, 36),
      new THREE.Vector3(-9, -2.5, 62),
      new THREE.Vector3(11, -2.5, 96),
      new THREE.Vector3(-4, -2.5, 145),
    ]);
    const pts = curve.getPoints(90);
    const verts = [];
    const idx = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const w = 1.6 + (i / pts.length) * 3.4;
      verts.push(p.x - w, p.y, p.z, p.x + w, p.y, p.z);
      if (i < pts.length - 1) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, []);

  // 5) Two parallax billowing moonlit cloud sea layers
  const cloudMatFar = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: cloudVertexShader,
        fragmentShader: cloudFragmentShader,
        uniforms: {
          uTime: sharedWindUniforms.uTime,
          uOpacity: { value: 0.78 },
          uSpeed: { value: 0.0065 },
          uBaseCol: { value: new THREE.Color('#243866') },
          uRimCol: { value: new THREE.Color('#6f8ac4') },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    []
  );

  const cloudMatNear = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: cloudVertexShader,
        fragmentShader: cloudFragmentShader,
        uniforms: {
          uTime: sharedWindUniforms.uTime,
          uOpacity: { value: 0.56 },
          uSpeed: { value: 0.011 },
          uBaseCol: { value: new THREE.Color('#30467a') },
          uRimCol: { value: new THREE.Color('#8ea8dc') },
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    []
  );

  // 6) Twinkling distant warm valley hamlet lights
  const { valleyLightsGeo, valleyLightsMat } = useMemo(() => {
    const rng = createRNG(9921);
    const count = 135;
    const pos = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      // Cluster loosely into 3 tiny glowing valley hamlets!
      const cluster = i % 3;
      const cx = cluster === 0 ? -19 : cluster === 1 ? 3 : 24;
      const cz = cluster === 0 ? 48 : cluster === 1 ? 66 : 52;
      pos[i * 3] = cx + (rng() - 0.5) * 18;
      pos[i * 3 + 1] = -2.2 + rng() * 1.4;
      pos[i * 3 + 2] = cz + (rng() - 0.5) * 16;
      phases[i] = rng();
      sizes[i] = 0.55 + rng() * 0.65;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    g.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    const m = new THREE.ShaderMaterial({
      vertexShader: lightVertexShader,
      fragmentShader: lightFragmentShader,
      uniforms: { uTime: sharedWindUniforms.uTime },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { valleyLightsGeo: g, valleyLightsMat: m };
  }, []);

  // 7) Falling sakura petals drifting across the cliffside moonlit sky
  const { petalsGeo, petalsMat } = useMemo(() => {
    const rng = createRNG(3349);
    const count = 65;
    const pos = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rng() - 0.5) * 14;
      pos[i * 3 + 1] = 1.2 + rng() * 6.5;
      pos[i * 3 + 2] = 1.0 + rng() * 5.5;
      phases[i] = rng();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const m = new THREE.ShaderMaterial({
      vertexShader: petalVertexShader,
      fragmentShader: petalFragmentShader,
      uniforms: { uTime: sharedWindUniforms.uTime },
      transparent: true,
      depthWrite: false,
    });
    return { petalsGeo: g, petalsMat: m };
  }, []);

  useFrame((state) => {
    if (treeRef.current) {
      treeRef.current.rotation.z = Math.sin(state.clock.getElapsedTime() * 0.65) * 0.012;
    }
  });

  return (
    <group name="cliff-landscape">
      {/* Main sculpted rocky cliff ledge (only when rendered standalone; continuous world uses unified Terrain) */}
      {standalone && <mesh geometry={cliffGeo} material={cliffMat} receiveShadow />}

      {/* Mossy stepping stones curving up to the bench */}
      {steppingStones.map((st, i) => (
        <mesh key={`step-${i}`} position={st.pos} rotation={[0, st.rot, 0]} scale={st.scale} receiveShadow>
          <cylinderGeometry args={[1, 1.05, 1, 9]} />
          <meshStandardMaterial color="#464d63" roughness={0.92} />
        </mesh>
      ))}

      {/* Dense swaying moonlit grass tufts & real 6-petal wildflowers */}
      <instancedMesh ref={grassRef} args={[grassGeo, grassMat, grassCount]} frustumCulled={false} />
      <instancedMesh ref={petalRef} args={[flowerPetalGeo, flowerPetalMat, flowerCount]} frustumCulled={false} />

      {/* Sculpted craggy boulders framing both cliff edges */}
      {rockConfigs.map((rk, i) => (
        <mesh key={`rk-${i}`} position={rk.pos} rotation={rk.rot} scale={rk.scale} castShadow receiveShadow>
          <dodecahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color="#343d57" roughness={0.94} />
        </mesh>
      ))}

      {/* Seamless tapered sakura tree framing upper-right edge */}
      <group ref={treeRef} name="cliff-sakura-tree">
        <mesh geometry={trunkGeo}>
          <meshStandardMaterial color="#2a2029" roughness={0.92} />
        </mesh>
        <mesh geometry={branchGeo}>
          <meshStandardMaterial color="#2a2029" roughness={0.92} />
        </mesh>
        <mesh geometry={subBranchGeo}>
          <meshStandardMaterial color="#2a2029" roughness={0.92} />
        </mesh>
        {sakuraClusters.map((c, idx) => (
          <sprite key={idx} position={c.pos} scale={c.scale}>
            <spriteMaterial map={sakuraTex} transparent depthWrite={false} opacity={0.9} color="#f5d9e8" />
          </sprite>
        ))}
      </group>

      {/* Organic painted silhouette cedar pine framing the left cliff edge (no blocky cones!) */}
      <sprite position={[4.45, 2.35, 3.6]} scale={[3.4, 5.6, 1]} name="cliff-pine">
        <spriteMaterial map={pineTex} transparent depthWrite={false} opacity={0.92} />
      </sprite>

      {/* Winding moonlit silver river glistening down in the valley */}
      <mesh geometry={riverGeo}>
        <meshBasicMaterial color="#9fc4f5" transparent opacity={0.5} />
      </mesh>

      {/* Two parallax drifting cloud sea layers curling visibly in FRONT of the nearest mountain ridge! */}
      <mesh position={[0, 1.4, 48]} rotation={[-Math.PI / 2 + 0.14, 0, 0]} material={cloudMatFar}>
        <planeGeometry args={[280, 96, 1, 1]} />
      </mesh>
      <mesh position={[0, 0.55, 34]} rotation={[-Math.PI / 2 + 0.12, 0, 0]} material={cloudMatNear}>
        <planeGeometry args={[220, 68, 1, 1]} />
      </mesh>

      {/* Twinkling warm valley hamlet lights */}
      <points geometry={valleyLightsGeo} material={valleyLightsMat} position={[0, 3.2, 0]} />

      {/* 4-layer atmospheric mountain amphitheater melting smoothly behind the cliff */}
      {mountainRanges.map((r, idx) => (
        <mesh key={idx} position={[0, 1.5, r.z]} geometry={r.geo} material={r.mat} />
      ))}

      {/* Gentle wind-blown sakura petals drifting across the cliff overlook */}
      <points ref={stemRef} geometry={petalsGeo} material={petalsMat} frustumCulled={false} />
    </group>
  );
}
