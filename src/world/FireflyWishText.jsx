import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { wishStage } from './wishAnchor';
import { useGardenStore } from '../state/useGardenStore';
import { getTerrainHeight } from './PathCurve';
import { createRNG } from './mathUtils';
import { safeColorGLSL } from '../shaders/windGLSL';

// Faithfully inspired by Argupta99/creative-code-reels/her-garden/src/night/FireflyHearts.jsx:
// Fireflies with 5-ghost curl trails gather from the flowers left-to-right to write
// "Happy New Year 2027" in cursive "Great Vibes" script, surrounded by floating pink hearts.
const GHOSTS = 5;
const MAX_TEXT = 4400;
const HEART_PTS = 52;

// Just 3 delicate floating heart offsets framing the 3-line sky wish: [right, up, depth offset, size, order]
const HEARTS = [
  [-4.1, 2.3, 0.2, 0.54, 0],
  [4.2, 2.4, 0.3, 0.56, 1],
  [3.0, -0.5, -0.2, 0.40, 2],
];

const vertexShader = /* glsl */ `
  uniform float uT;
  uniform float uFade;
  uniform float uPx;
  uniform vec3 uR;

  attribute vec3 aCenter;
  attribute vec3 aOff;
  attribute vec4 aS;    // seeds xyz, w = 0 words / 1 heart
  attribute vec3 aTime; // gather start, rise start, ghost index

  varying float vA;
  varying float vHeart;

  vec3 at(float t) {
    vec3 s = aS.xyz;
    vec3 wander = position + vec3(
      sin(t * (0.3 + s.x * 0.4) + s.y * 40.0) * 0.65,
      sin(t * (0.5 + s.z * 0.5) + s.x * 20.0) * 0.28,
      cos(t * (0.35 + s.y * 0.3) + s.z * 30.0) * 0.65
    );
    float g = smoothstep(0.0, 1.0, (t - aTime.x) / (0.95 + s.y * 0.35));
    float pulse = 1.0 + 0.07 * sin(t * 3.4 + aS.w * aTime.y) * aS.w;
    float rise = mod(max(0.0, t - aTime.y) * 0.18, 2.8) * aS.w;
    vec3 tgt = aCenter + aOff * pulse + vec3(0.0, rise, 0.0)
             + vec3(sin(t * 2.1 + s.x * 50.0), sin(t * 1.7 + s.y * 50.0), 0.0) * 0.014;
    float a = s.z * 6.2832 + g * 4.0;
    vec3 curl = (uR * cos(a) + vec3(0.0, 1.0, 0.0) * sin(a)) * sin(g * 3.1416) * (0.55 + s.x * 0.65);
    return mix(wander, tgt, g) + curl;
  }

  void main() {
    float k = aTime.z;
    float t = uT - k * 0.032;
    vec4 mv = modelViewMatrix * vec4(at(t), 1.0);
    float g = smoothstep(0.0, 1.0, (uT - aTime.x) / 1.0);
    float flying = sin(g * 3.1416);
    float blink = mix(
      pow(max(0.0, sin(uT * (1.3 + aS.x * 1.5) + aS.z * 60.0)), 3.0),
      0.88 + 0.12 * sin(uT * 4.0 + aS.x * 30.0),
      g
    );
    float trail = k < 0.5 ? 1.0 : flying * pow(max(0.0, 1.0 - k / ${GHOSTS}.0), 2.0) * 0.55;
    vA = uFade * (0.28 + 0.72 * blink) * trail * smoothstep(0.8, 2.4, -mv.z);
    vHeart = aS.w;
    float baseSz = k < 0.5 ? (2.8 + aS.w * 0.5) : 2.1;
    gl_PointSize = clamp(baseSz * uPx * 10.2 / max(-mv.z, 1.0) * (1.0 + 0.18 * (1.0 - g)), 1.5, 9.0 * uPx);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  varying float vA;
  varying float vHeart;
  ${safeColorGLSL}

  void main() {
    if (vA <= 0.005) discard;
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    // Crisp bright firefly core with tight falloff (no fuzzy blurry halo)
    float core = smoothstep(0.5, 0.14, d);
    float spark = pow(max(core, 0.0001), 1.35);
    vec3 goldCol = pow(vec3(1.0, 0.84, 0.44), vec3(2.2));
    vec3 roseCol = pow(vec3(1.0, 0.48, 0.66), vec3(2.2));
    vec3 col = mix(goldCol, roseCol, vHeart);
    vec3 outCol = safeColor(col * spark * vA * 1.18, col * 0.4);
    gl_FragColor = vec4(outCol, 1.0);
  }
`;

export function FireflyWishText() {
  const { size } = useThree();
  const isWishOpen = useGardenStore((s) => s.isWishOpen);
  const pointsRef = useRef();
  const builtVersionRef = useRef(-1);
  const builtAspectBucketRef = useRef('');
  const buildingRef = useRef(false);
  const fadeRef = useRef(0);
  const startMsRef = useRef(0);
  const deadRef = useRef(false);

  const { geometry, material } = useMemo(() => {
    const N = (MAX_TEXT + HEARTS.length * HEART_PTS) * GHOSTS;
    const g = new THREE.BufferGeometry();
    for (const [name, size] of [
      ['position', 3],
      ['aCenter', 3],
      ['aOff', 3],
      ['aS', 4],
      ['aTime', 3],
    ]) {
      g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(N * size), size));
    }
    g.setDrawRange(0, 0);

    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uT: { value: 0 },
        uFade: { value: 0 },
        uPx: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uR: { value: new THREE.Vector3(-1, 0, 0) },
      },
      vertexShader,
      fragmentShader,
    });
    return { geometry: g, material: m };
  }, []);

  useEffect(() => {
    deadRef.current = false;
    return () => {
      deadRef.current = true;
    };
  }, []);

  const buildWishPoints = async (targetVersion, aspectBucket, isResize = false) => {
    if (buildingRef.current) return;
    buildingRef.current = true;
    const prevVersion = builtVersionRef.current;
    builtVersionRef.current = targetVersion;
    builtAspectBucketRef.current = aspectBucket;

    // Only await font load if not already loaded (keeps resize instant & avoids resetting clock!)
    const fontLoaded =
      typeof document !== 'undefined' &&
      document.fonts &&
      typeof document.fonts.check === 'function' &&
      document.fonts.check('158px "Great Vibes"');

    if (!fontLoaded) {
      try {
        await Promise.race([
          document.fonts.load('160px "Great Vibes"'),
          new Promise((res) => setTimeout(res, 900)),
        ]);
      } catch {
        // Fallback cleanly if offline
      }
    }
    if (deadRef.current) {
      buildingRef.current = false;
      return;
    }

    const F = wishStage.forward;
    const R = wishStage.right;
    const U = new THREE.Vector3(0, 1, 0);
    material.uniforms.uR.value.copy(R);

    const isPortrait = aspectBucket === 'portrait';
    const isTablet = aspectBucket === 'tablet';

    // Fit 3-line cursive wish comfortably in the open upper starry sky above the lanterns on phones & PC!
    const textDist = isPortrait ? 14.8 : 15.0;
    const textLift = isPortrait ? 7.65 : 5.75;
    const C = wishStage.camPos
      .clone()
      .addScaledVector(F, textDist)
      .addScaledVector(U, textLift);

    const cv = document.createElement('canvas');
    cv.width = 1400;
    cv.height = 680;
    const cx = cv.getContext('2d');
    cx.clearRect(0, 0, cv.width, cv.height);
    cx.fillStyle = '#fff';
    cx.textAlign = 'center';
    cx.textBaseline = 'alphabetic';

    cx.font = '158px "Great Vibes", "Cormorant Garamond", cursive';
    cx.fillText('Happy New Year', 700, 178);

    cx.font = '166px "Great Vibes", "Cormorant Garamond", cursive';
    cx.fillText('2027', 700, 368);

    cx.font = '196px "Great Vibes", "Cormorant Garamond", cursive';
    cx.fillText('Aanya', 700, 568);

    const worldWidth = isPortrait ? 6.6 : isTablet ? 8.2 : 9.4;
    const scale = worldWidth / 1280;
    const img = cx.getImageData(0, 0, cv.width, cv.height).data;
    const Rn = createRNG(2027);
    const pts = [];
    for (let y = 0; y < cv.height; y += 4) {
      for (let x = 0; x < cv.width; x += 4) {
        if (img[(y * cv.width + x) * 4 + 3] > 140) {
          pts.push([x + (Rn() - 0.5) * 1.1, y + (Rn() - 0.5) * 1.1]);
        }
      }
    }
    while (pts.length > MAX_TEXT) {
      pts.splice(Math.floor(Rn() * pts.length), 1);
    }

    const items = [];
    for (const [x, y] of pts) {
      const off = new THREE.Vector3()
        .addScaledVector(R, (x - 700) * scale)
        .addScaledVector(U, -(y - 340) * scale);
      // Crisp left-to-right writing completing within ~2.4s across all devices
      const gatherStart = 0.12 + ((x - 100) / 1200) * 1.05 + Rn() * 0.18;
      items.push([C, off, 0, gatherStart, 999]);
    }

    // Just 3 delicate hearts scaled proportionally to viewport width
    const hSpreadScale = isPortrait ? 0.68 : isTablet ? 0.85 : 1.0;
    for (const [r, u, d, sz, ord] of HEARTS) {
      const hc = C.clone()
        .addScaledVector(F, d)
        .addScaledVector(R, r * hSpreadScale)
        .addScaledVector(U, (u - 1.2) * (isPortrait ? 0.82 : 1.0));
      const t0 = 0.2 + ord * 0.22;
      for (let i = 0; i < HEART_PTS; i++) {
        const a = (i / HEART_PTS) * Math.PI * 2;
        const hx = 16 * Math.sin(a) ** 3;
        const hy =
          13 * Math.cos(a) -
          5 * Math.cos(2 * a) -
          2 * Math.cos(3 * a) -
          Math.cos(4 * a);
        const off = new THREE.Vector3()
          .addScaledVector(R, (hx / 17) * sz)
          .addScaledVector(U, (hy / 17) * sz);
        items.push([hc, off, 1, t0 + Rn() * 0.35, t0 + 2.4]);
      }
    }

    const P = geometry.attributes.position.array;
    const Cn = geometry.attributes.aCenter.array;
    const O = geometry.attributes.aOff.array;
    const S = geometry.attributes.aS.array;
    const T = geometry.attributes.aTime.array;

    let v = 0;
    for (const [center, off, kind, gs, rs] of items) {
      const sx = Rn();
      const sy = Rn();
      const sz = Rn();
      const st = wishStage.camPos
        .clone()
        .addScaledVector(F, 3.0 + Rn() * 14)
        .addScaledVector(R, (Rn() - 0.5) * 14);
      // Clamp starting fireflies to cliffside height so none launch from far below the canyon drop!
      st.y = Math.max(wishStage.girlPos.y - 1.2, getTerrainHeight(st.x, st.z)) + 0.35 + Math.pow(Rn(), 1.5) * 2.0;

      for (let k = 0; k < GHOSTS; k++, v++) {
        P[v * 3] = st.x;
        P[v * 3 + 1] = st.y;
        P[v * 3 + 2] = st.z;
        Cn[v * 3] = center.x;
        Cn[v * 3 + 1] = center.y;
        Cn[v * 3 + 2] = center.z;
        O[v * 3] = off.x;
        O[v * 3 + 1] = off.y;
        O[v * 3 + 2] = off.z;
        S[v * 4] = sx;
        S[v * 4 + 1] = sy;
        S[v * 4 + 2] = sz;
        S[v * 4 + 3] = kind;
        T[v * 3] = gs;
        T[v * 3 + 1] = rs;
        T[v * 3 + 2] = k;
      }
    }

    for (const n of ['position', 'aCenter', 'aOff', 'aS', 'aTime']) {
      geometry.attributes[n].needsUpdate = true;
    }
    geometry.setDrawRange(0, v);
    // Keep fireflies already formed when simply resizing/rotating the viewport!
    if (!isResize && prevVersion !== targetVersion) {
      startMsRef.current = performance.now();
    }
    buildingRef.current = false;
  };

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);

    const aspect = size.height > 0 ? size.width / size.height : 16 / 9;
    const aspectBucket = aspect < 0.92 ? 'portrait' : aspect < 1.35 ? 'tablet' : 'desktop';

    const versionChanged = builtVersionRef.current !== wishStage.version;
    const bucketChanged = builtAspectBucketRef.current !== aspectBucket;

    if (isWishOpen && wishStage.ready && (versionChanged || bucketChanged)) {
      buildWishPoints(wishStage.version, aspectBucket, !versionChanged && bucketChanged);
    }

    const target = isWishOpen && wishStage.ready ? 1 : 0;
    fadeRef.current = THREE.MathUtils.lerp(fadeRef.current, target, Math.min(1, dt * 3.5));
    material.uniforms.uFade.value = fadeRef.current;

    if (isWishOpen && startMsRef.current > 0) {
      // Use real elapsed wall-clock seconds so the text finishes writing in ~2.5s on ALL devices (even low-FPS phones!)
      material.uniforms.uT.value = (performance.now() - startMsRef.current) / 1000;
    }
    if (pointsRef.current) {
      pointsRef.current.visible = fadeRef.current > 0.01;
    }
  });

  return (
    <points
      ref={pointsRef}
      geometry={geometry}
      material={material}
      frustumCulled={false}
      visible={false}
      renderOrder={5}
      name="firefly-wish-text"
    />
  );
}
