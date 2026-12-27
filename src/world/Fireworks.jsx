import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { wishStage } from './wishAnchor';
import { useGardenStore } from '../state/useGardenStore';
import { safeColorGLSL } from '../shaders/windGLSL';

const SHELL_COUNT = 9;
const SPARKS_PER_SHELL = 140;
const TRAIL_GHOSTS = 5;
const TOTAL_POINTS = SHELL_COUNT * (SPARKS_PER_SHELL + 1) * TRAIL_GHOSTS;

const FIREWORK_PALETTES = [
  ['#ffd97d', '#fff0b8', '#ffad5a'], // Champagne Gold
  ['#ff8cb8', '#ffd0e2', '#ffb26e'], // Rose Gold & Peach
  ['#80c8ff', '#d4ecff', '#a896ff'], // Sapphire & Starlight
  ['#c996ff', '#f0d8ff', '#ff94c2'], // Lavender Blossom
  ['#ff7a70', '#ffc478', '#fff1c9'], // Warm Coral & Ivory
  ['#7de8c8', '#d6fff2', '#ffd984'], // Mint & Gold
];

const vertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;

  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float dist = max(-mv.z, 1.0);
    gl_PointSize = clamp(aSize * (280.0 / dist), 0.0, 26.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  ${safeColorGLSL}

  void main() {
    if (vAlpha <= 0.01) discard;
    vec2 c = gl_PointCoord - vec2(0.5);
    float d = length(c);
    if (d > 0.5) discard;
    float core = smoothstep(0.5, 0.0, d);
    core = core * core;
    vec3 col = safeColor(vColor * (0.95 + core * 0.95), vColor);
    gl_FragColor = vec4(col, core * vAlpha);
  }
`;

function initShell(shell, idx, time, stagger = 0) {
  const pal = FIREWORK_PALETTES[(idx + Math.floor(Math.random() * FIREWORK_PALETTES.length)) % FIREWORK_PALETTES.length];
  shell.palette = pal.map((h) => new THREE.Color(h));

  // Frame bursts gracefully left & right across the horizon so the sky wish text shines cleanly!
  const side = idx % 2 === 0 ? -1 : 1;
  const spreadX = side * (7.5 + Math.random() * 14.5) + (idx === 4 ? (Math.random() - 0.5) * 8 : 0);
  const depth = 32 + Math.random() * 22;
  shell.offsetRight = spreadX;
  shell.depth = depth;
  shell.burstHeight = 7.5 + Math.random() * 9.5;

  shell.launchTime = time + stagger;
  shell.riseDur = 0.85 + Math.random() * 0.45;
  shell.burstDur = 2.0 + Math.random() * 0.9;
  shell.pattern = idx % 3; // 0: chrysanthemum, 1: double-ring, 2: willow droop
  shell.hasFlashed = false;

  // Pre-generate deterministic spark directions for this shell
  for (let s = 0; s < SPARKS_PER_SHELL; s++) {
    const u = Math.random();
    const v = Math.random();
    const theta = u * Math.PI * 2;
    let phi = Math.acos(2 * v - 1);
    let speed = 5.2 + Math.random() * 2.4;

    if (shell.pattern === 1) {
      // Crisp double-ring burst
      if (s < SPARKS_PER_SHELL * 0.55) {
        phi = Math.PI * 0.5 + (Math.random() - 0.5) * 0.14;
        speed = 6.2 + Math.random() * 0.8;
      } else {
        phi = Math.PI * 0.5 + (Math.random() - 0.5) * 0.12;
        speed = 3.2 + Math.random() * 0.6;
      }
    } else if (shell.pattern === 2) {
      // Graceful golden willow
      speed = 3.8 + Math.random() * 2.8;
    }

    shell.dirs[s * 3] = Math.sin(phi) * Math.cos(theta) * speed;
    shell.dirs[s * 3 + 1] = Math.cos(phi) * speed;
    shell.dirs[s * 3 + 2] = Math.sin(phi) * Math.sin(theta) * speed;
    shell.sparkColorIdx[s] = s % 3;
    shell.sparkPhase[s] = Math.random() * 6.283;
  }
}

export function Fireworks() {
  const isWishOpen = useGardenStore((s) => s.isWishOpen);
  const pointsRef = useRef();
  const fadeRef = useRef(0);
  const initializedRef = useRef(false);

  const { geometry, material, shells } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(TOTAL_POINTS * 3);
    const sizes = new Float32Array(TOTAL_POINTS);
    const alphas = new Float32Array(TOTAL_POINTS);
    const colors = new Float32Array(TOTAL_POINTS * 3);

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const list = [];
    for (let i = 0; i < SHELL_COUNT; i++) {
      list.push({
        offsetRight: 0,
        depth: 40,
        burstHeight: 14,
        launchTime: 0,
        riseDur: 1,
        burstDur: 2.2,
        pattern: 0,
        hasFlashed: false,
        palette: [new THREE.Color('#ffd97d'), new THREE.Color('#fff0b8'), new THREE.Color('#ffad5a')],
        dirs: new Float32Array(SPARKS_PER_SHELL * 3),
        sparkColorIdx: new Uint8Array(SPARKS_PER_SHELL),
        sparkPhase: new Float32Array(SPARKS_PER_SHELL),
      });
    }

    return { geometry: geo, material: mat, shells: list };
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();

    const targetFade = isWishOpen && wishStage.ready ? 1 : 0;
    fadeRef.current = THREE.MathUtils.lerp(fadeRef.current, targetFade, dt * 2.5);
    const master = fadeRef.current;

    if (!pointsRef.current) return;
    pointsRef.current.visible = master > 0.01;
    if (!pointsRef.current.visible) {
      initializedRef.current = false;
      wishStage.flashIntensity = THREE.MathUtils.lerp(wishStage.flashIntensity, 0, dt * 3);
      return;
    }

    if (!initializedRef.current) {
      shells.forEach((sh, i) => initShell(sh, i, t, i * 0.42));
      initializedRef.current = true;
    }

    const posAttr = geometry.attributes.position;
    const sizeAttr = geometry.attributes.aSize;
    const alphaAttr = geometry.attributes.aAlpha;
    const colAttr = geometry.attributes.aColor;
    const P = posAttr.array;
    const S = sizeAttr.array;
    const A = alphaAttr.array;
    const C = colAttr.array;

    const baseX = wishStage.girlPos.x;
    const baseY = wishStage.girlPos.y;
    const baseZ = wishStage.girlPos.z;
    const fwd = wishStage.forward;
    const right = wishStage.right;

    // Decay firework flash shimmer on the girl
    wishStage.flashIntensity = Math.max(0, wishStage.flashIntensity - dt * 1.45);

    const aspect = state.size.height > 0 ? state.size.width / state.size.height : 16 / 9;
    const xSpreadScale = aspect < 0.92 ? 0.52 : aspect < 1.35 ? 0.78 : 1.0;

    let v = 0;

    for (let i = 0; i < SHELL_COUNT; i++) {
      const sh = shells[i];
      const elapsed = t - sh.launchTime;
      const totalLife = sh.riseDur + sh.burstDur;

      if (elapsed > totalLife) {
        initShell(sh, i, t, 0.15 + Math.random() * 0.65);
      }

      const cx = baseX + fwd.x * sh.depth + right.x * (sh.offsetRight * xSpreadScale);
      const cz = baseZ + fwd.z * sh.depth + right.z * (sh.offsetRight * xSpreadScale);

      const isRising = elapsed >= 0 && elapsed < sh.riseDur;
      const isBursting = elapsed >= sh.riseDur && elapsed <= totalLife;

      if (isBursting && !sh.hasFlashed) {
        sh.hasFlashed = true;
        wishStage.flashColor.copy(sh.palette[0]);
        wishStage.flashIntensity = Math.min(1.0, wishStage.flashIntensity + 0.85);
      }

      // 1) Rocket comet (1 point x TRAIL_GHOSTS)
      for (let g = 0; g < TRAIL_GHOSTS; g++, v++) {
        const gt = elapsed - g * 0.04;
        if (isRising && gt >= 0) {
          const p = Math.min(1, gt / sh.riseDur);
          const easeP = 1 - Math.pow(1 - p, 2);
          P[v * 3] = cx + Math.sin(gt * 9 + i) * 0.12;
          P[v * 3 + 1] = baseY + 0.6 + easeP * sh.burstHeight;
          P[v * 3 + 2] = cz;
          S[v] = g === 0 ? 1.8 : 1.15 - g * 0.18;
          A[v] = master * (1 - g / TRAIL_GHOSTS) * (g === 0 ? 1.0 : 0.65);
          C[v * 3] = 1.0;
          C[v * 3 + 1] = 0.88;
          C[v * 3 + 2] = 0.6;
        } else {
          A[v] = 0;
          S[v] = 0;
        }
      }

      // 2) Burst sparks (SPARKS_PER_SHELL x TRAIL_GHOSTS)
      const bt = elapsed - sh.riseDur;
      const grav = sh.pattern === 2 ? 2.4 : 1.95;
      const drag = sh.pattern === 2 ? 0.65 : 0.88;

      for (let s = 0; s < SPARKS_PER_SHELL; s++) {
        const vx = sh.dirs[s * 3];
        const vy = sh.dirs[s * 3 + 1];
        const vz = sh.dirs[s * 3 + 2];
        const sc = sh.palette[sh.sparkColorIdx[s]];
        const phase = sh.sparkPhase[s];

        for (let g = 0; g < TRAIL_GHOSTS; g++, v++) {
          const gt = bt - g * 0.045;
          if (isBursting && gt >= 0) {
            const norm = gt / sh.burstDur;
            const travel = (1 - Math.exp(-gt * 1.45 * drag)) / (1.45 * drag);
            const px = cx + vx * travel;
            const py = baseY + 0.6 + sh.burstHeight + vy * travel - 0.5 * grav * gt * gt;
            const pz = cz + vz * travel;

            const twinkle = 0.72 + 0.28 * Math.sin(t * 16 + phase);
            const fade = Math.max(0, 1 - Math.pow(norm, 1.55));
            const ghostFade = g === 0 ? 1.0 : Math.pow(1 - g / TRAIL_GHOSTS, 1.6) * 0.68;

            P[v * 3] = px;
            P[v * 3 + 1] = py;
            P[v * 3 + 2] = pz;
            S[v] = (g === 0 ? 1.65 : 1.15 - g * 0.14) * (0.65 + fade * 0.55);
            A[v] = master * fade * ghostFade * twinkle;
            C[v * 3] = sc.r;
            C[v * 3 + 1] = sc.g;
            C[v * 3 + 2] = sc.b;
          } else {
            A[v] = 0;
            S[v] = 0;
          }
        }
      }
    }

    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  });

  return (
    <points
      ref={pointsRef}
      geometry={geometry}
      material={material}
      frustumCulled={false}
      visible={false}
      renderOrder={4}
      name="wish-fireworks"
    />
  );
}
