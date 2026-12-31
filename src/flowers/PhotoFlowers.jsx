import React, { useMemo, useEffect } from 'react';
import { useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import atlas from './garden-atlas.json';
import { windGLSL, safeColorGLSL, sharedWindUniforms } from '../shaders/windGLSL';
import { createRNG, noise2D } from '../world/mathUtils';
import {
  getTerrainHeight,
  getDistanceToPath,
  getPathCenterX,
  GARDEN_END_Z,
  SUN_DIRECTION,
} from '../world/PathCurve';
import { setFlowerAnchors } from './flowerRegistry';

const SPR = Object.fromEntries(atlas.sprites.map((s) => [s.name, s]));
const rectOf = (s) => [
  s.x / atlas.width,
  1 - (s.y + s.h) / atlas.height,
  s.w / atlas.width,
  s.h / atlas.height,
];

const POPPY = {
  warm: {
    plants: ['poppy_peach'],
    heads: ['poppy_coral'],
    buds: ['bud_peach', 'bud_poppy_coral'],
  },
  red: {
    plants: ['poppy_crimson'],
    heads: ['poppy_red', 'poppy_crimson_gold'],
    buds: ['bud_scarlet', 'bud_poppy_coral'],
  },
};
const COSMOS = ['cosmos_pink', 'cosmos_magenta', 'cosmos_white', 'cosmos_lavender'];
const PLANT_H = {
  poppy_peach: [0.78, 1.1],
  poppy_crimson: [0.48, 0.66],
  bud_peach: [0.44, 0.64],
  bud_scarlet: [0.58, 0.84],
  bud_cosmos: [0.64, 0.96],
};

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// High-density botanical garden planting across the full 250m Flower Garden (z = -6..GARDEN_END_Z + 12)
function plantPhotoGarden(flowerTarget, leafTarget) {
  const R = createRNG(2024);
  const cards = [];
  const stems = [];
  const heads = [];

  function headOnStem(n, x, y, z, H, D, bright, type) {
    const s = SPR[n];
    const la = R() * Math.PI * 2;
    const lm = 0.03 + R() * 0.1;
    const lx = Math.cos(la) * lm;
    const lz = Math.sin(la) * lm;
    const flex = 0.16 * (H / 0.8);
    const w = s.w >= s.h ? D : (D * s.w) / s.h;
    const h = s.w >= s.h ? (D * s.h) / s.w : D;
    const squash = type === 'cosmos' ? 0.78 + R() * 0.22 : 1;
    cards.push({
      s,
      x,
      y,
      z,
      w,
      h: h * squash,
      head: true,
      H,
      lx,
      lz,
      flex,
      bright,
      roll: (R() - 0.5) * (type === 'cosmos' ? 0.6 : 0.25),
    });
    stems.push({
      x,
      y,
      z,
      H,
      lx,
      lz,
      flex,
      thick: type === 'cosmos' ? 0.0058 : 0.0078,
      tint: 0.85 + R() * 0.25,
    });
    if (getDistanceToPath(x, z) < 12) {
      heads.push({
        x: x + lx,
        y: y + H,
        z: z + lz,
        baseX: x,
        baseZ: z,
        species: type,
        s: flex / 0.16,
      });
    }
  }

  let tries = 0;
  while (cards.length < flowerTarget && tries++ < flowerTarget * 12) {
    const z = R() * (GARDEN_END_Z + 12) - 6;
    if (z > GARDEN_END_Z - 12 && R() < (z - (GARDEN_END_Z - 12)) / 24) continue;
    const cx = getPathCenterX(z);
    const side = R() < 0.5 ? -1 : 1;
    const r = 0.42 + Math.pow(R(), 1.52) * 32;
    const x = cx + side * r;

    if (z > GARDEN_END_Z - 14 && Math.abs(x - cx) < 5.0) continue;
    const dp = getDistanceToPath(x, z);
    if (dp < 0.46) continue;

    // Species drifts: poppies and cosmos flourish in rich overlapping organic patches
    const fp = noise2D(x * 0.085 + 11.3, z * 0.085 - 4.1);
    const fc = noise2D(x * 0.085 - 27.7, z * 0.085 + 19.2);
    const wp = smooth(0.34, 0.62, fp);
    const wc = smooth(0.36, 0.64, fc);
    if (R() > Math.max(wp, wc) * 0.9 + 0.12) continue;

    const y = getTerrainHeight(x, z);
    const near = dp < 1.6 ? 0.74 : 1.0;
    const bright = 0.9 + R() * 0.16;
    const isPoppy = R() < wp / (wp + wc + 1e-5);

    if (isPoppy) {
      const pal = noise2D(x * 0.045 + 5, z * 0.045 + 9) < 0.47 ? POPPY.red : POPPY.warm;
      const roll = R();
      if (roll < 0.3) {
        const n = pal.plants[Math.floor(R() * pal.plants.length)];
        const hr = PLANT_H[n];
        cards.push({
          s: SPR[n],
          x,
          y,
          z,
          h: (hr[0] + R() * (hr[1] - hr[0])) * near,
          bright,
          yaw: (R() - 0.5) * 0.5,
        });
      } else if (roll < 0.48) {
        const n = pal.buds[Math.floor(R() * pal.buds.length)];
        if (SPR[n].kind === 'plant') {
          const hr = PLANT_H[n];
          cards.push({
            s: SPR[n],
            x,
            y,
            z,
            h: (hr[0] + R() * (hr[1] - hr[0])) * near,
            bright,
            yaw: (R() - 0.5) * 0.5,
          });
        } else {
          headOnStem(n, x, y, z, 0.4 + R() * 0.34, 0.14 + R() * 0.05, bright, 'poppy');
        }
      } else {
        const n = pal.heads[Math.floor(R() * pal.heads.length)];
        headOnStem(n, x, y, z, (0.45 + R() * 0.44) * near, 0.22 + R() * 0.09, bright, 'poppy');
      }
    } else if (R() < 0.15) {
      const hr = PLANT_H.bud_cosmos;
      cards.push({
        s: SPR.bud_cosmos,
        x,
        y,
        z,
        h: (hr[0] + R() * (hr[1] - hr[0])) * near,
        bright,
        yaw: (R() - 0.5) * 0.5,
      });
    } else {
      const dom = Math.floor(Math.abs(noise2D(x * 0.05 - 3, z * 0.05 + 17)) * 3.999) % 4;
      const n = COSMOS[R() < 0.72 ? dom : Math.floor(R() * 4)];
      headOnStem(n, x, y, z, (0.62 + R() * 0.44) * near, 0.2 + R() * 0.08, bright, 'cosmos');
    }
  }

  // Real photographic foliage sprays woven thickly around stems and meadow floor
  const nFlowers = cards.length;
  tries = 0;
  while (cards.length - nFlowers < leafTarget && tries++ < leafTarget * 8) {
    const z = R() * (GARDEN_END_Z + 8) - 6;
    const cx = getPathCenterX(z);
    const side = R() < 0.5 ? -1 : 1;
    const r = 0.38 + Math.pow(R(), 1.32) * 22;
    const x = cx + side * r;

    if (z > GARDEN_END_Z - 14 && Math.abs(x - cx) < 5.0) continue;
    const dp = getDistanceToPath(x, z);
    if (dp < 0.38) continue;

    const fp = noise2D(x * 0.085 + 11.3, z * 0.085 - 4.1);
    const fc = noise2D(x * 0.085 - 27.7, z * 0.085 + 19.2);
    const pick = R();
    const n =
      fp > 0.5 && pick < 0.7
        ? 'leaf_poppy'
        : fc > 0.5 && pick < 0.7
        ? 'leaf_cosmos'
        : R() < 0.55
        ? 'leaf_broad'
        : 'leaf_stem';
    cards.push({
      s: SPR[n],
      x,
      y: getTerrainHeight(x, z),
      z,
      h: (0.28 + R() * 0.38) * (dp < 1.2 ? 0.72 : 1.0),
      bright: 0.76 + R() * 0.22,
      yaw: (R() - 0.5) * 1.1,
    });
  }

  return { cards, stems, heads };
}

const cardVert = /* glsl */ `
  ${windGLSL}
  attribute vec3 iPos;   // ground root
  attribute vec4 iRect;  // atlas uv rect
  attribute vec4 iSize;  // width, height (m), anchor u, anchor v
  attribute vec4 iStem;  // stem height (0 = stands on ground), lean x, lean z, flex
  attribute vec4 iMisc;  // brightness, yaw jitter, roll, unused
  uniform vec3 uSun;
  varying vec2 vUv;
  varying float vFogDepth;
  varying float vShade;
  varying float vBack;

  void main() {
    vec2 c = uv;
    vec2 local = vec2((c.x - iSize.z) * iSize.x, (c.y - iSize.w) * iSize.y);
    vec3 toCam = cameraPosition - iPos;
    float yaw = atan(toCam.x, toCam.z) + iMisc.y;
    vec3 fwd = vec3(sin(yaw), 0.0, cos(yaw));
    vec3 right = vec3(fwd.z, 0.0, -fwd.x);
    vec3 wp;

    if (iStem.x <= 0.0) {
      float bow = c.x - 0.5;
      wp = iPos + right * local.x + vec3(0.0, local.y, 0.0) - fwd * (bow * bow * iSize.x * 0.35);
      vec3 wind = getWind(iPos, uTime, uWindStrength) * (iStem.w * 4.5 * c.y * c.y);
      wp += wind;
      vShade = mix(0.56, 1.02, smoothstep(0.0, 0.38, local.y)) * iMisc.x;
    } else {
      vec3 wind = getWind(iPos, uTime, uWindStrength) * (iStem.w * 4.5);
      vec3 tip = iPos + vec3(iStem.y, iStem.x, iStem.z) + wind;
      float cr = cos(iMisc.z);
      float sr = sin(iMisc.z);
      vec2 l = vec2(cr * local.x - sr * local.y, sr * local.x + cr * local.y);
      wp = tip + right * l.x + vec3(0.0, l.y, 0.0) + fwd * 0.018;
      vShade = iMisc.x;
    }

    vec4 mv = viewMatrix * vec4(wp, 1.0);
    gl_Position = projectionMatrix * mv;
    vUv = iRect.xy + c * iRect.zw;
    vFogDepth = -mv.z;
    vec3 viewDir = normalize(wp - cameraPosition);
    vBack = pow(clamp(dot(viewDir, normalize(uSun)), 0.0001, 1.0), 4.0);
  }
`;

const cardFrag = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNightMix;
  varying vec2 vUv;
  varying float vFogDepth;
  varying float vShade;
  varying float vBack;

  ${safeColorGLSL}

  vec3 toLinear(vec3 s) { return pow(max(s, vec3(0.0)), vec3(2.2)); }

  void main() {
    vec4 t = texture2D(uMap, vUv);
    if (t.a < 0.24) discard;
    float a = smoothstep(0.24, 0.56, t.a);

    vec3 dayLight = toLinear(vec3(1.0, 0.90, 0.77)) * 1.05;
    vec3 nightLight = toLinear(vec3(0.46, 0.58, 0.86)) * 0.82;
    vec3 lightTint = mix(dayLight, nightLight, uNightMix);

    vec3 dayGlow = toLinear(vec3(1.0, 0.72, 0.38)) * 0.9;
    vec3 nightGlow = toLinear(vec3(0.62, 0.78, 1.0)) * 0.55;
    vec3 glowTint = mix(dayGlow, nightGlow, uNightMix);

    vec3 c = t.rgb * lightTint * vShade;
    c += t.rgb * glowTint * vBack;

    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    c = mix(c, uFogColor, clamp(fogFactor, 0.0, 1.0));
    gl_FragColor = vec4(safeColor(c, t.rgb * 0.4), a);
  }
`;

const stemVert = /* glsl */ `
  ${windGLSL}
  attribute vec3 iPos;
  attribute vec4 iStem;
  attribute vec2 iLook;
  uniform vec3 uSun;
  varying float vSide;
  varying float vK;
  varying float vFogDepth;
  varying float vBack;
  varying float vTint;

  void main() {
    float k = uv.y;
    vec3 wind = getWind(iPos, uTime, uWindStrength) * (iStem.w * 4.5 * k * k);
    vec3 p = iPos + vec3(iStem.y * k * k, iStem.x * k, iStem.z * k * k) + wind;
    vec3 tang = normalize(vec3(2.0 * iStem.y * k, iStem.x, 2.0 * iStem.z * k) + vec3(0.0, 0.001, 0.0));
    vec3 side = normalize(cross(tang, normalize(cameraPosition - p)) + vec3(0.0001));
    p += side * (uv.x - 0.5) * iLook.x * mix(1.18, 0.75, k);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vSide = uv.x;
    vK = k;
    vTint = iLook.y;
    vFogDepth = -mv.z;
    vBack = pow(clamp(dot(normalize(p - cameraPosition), normalize(uSun)), 0.0001, 1.0), 4.0);
  }
`;

const stemFrag = /* glsl */ `
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNightMix;
  varying float vSide;
  varying float vK;
  varying float vFogDepth;
  varying float vBack;
  varying float vTint;

  ${safeColorGLSL}

  vec3 toLinear(vec3 s) { return pow(max(s, vec3(0.0)), vec3(2.2)); }

  void main() {
    float r = vSide * 2.0 - 1.0;
    float round_ = 0.55 + 0.45 * sqrt(max(1.0 - r * r, 0.0));
    vec3 stemA = mix(toLinear(vec3(0.24, 0.37, 0.11)), toLinear(vec3(0.08, 0.18, 0.14)), uNightMix);
    vec3 stemB = mix(toLinear(vec3(0.49, 0.62, 0.25)), toLinear(vec3(0.18, 0.34, 0.28)), uNightMix);
    vec3 glow = mix(toLinear(vec3(1.0, 0.72, 0.38)), toLinear(vec3(0.62, 0.78, 1.0)), uNightMix);
    vec3 c = mix(stemA, stemB, vK) * vTint * round_ * mix(0.55, 1.05, smoothstep(0.0, 0.5, vK));
    c += stemB * glow * vBack * (1.0 - abs(r)) * 1.1;
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    c = mix(c, uFogColor, clamp(fogFactor, 0.0, 1.0));
    gl_FragColor = vec4(safeColor(c, stemA), 1.0);
  }
`;

function buildCardMesh(cards, tex, sunDir) {
  const base = new THREE.PlaneGeometry(1, 1, 2, 5);
  base.translate(0.5, 0.5, 0);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.attributes.position);
  g.setAttribute('uv', base.attributes.uv);

  const n = cards.length;
  const pos = new Float32Array(n * 3);
  const rect = new Float32Array(n * 4);
  const size = new Float32Array(n * 4);
  const stem = new Float32Array(n * 4);
  const misc = new Float32Array(n * 4);

  cards.forEach((c, i) => {
    const s = c.s;
    const h = c.h;
    const w = c.w ?? (h * s.w) / s.h;
    pos.set([c.x, c.y - 0.01, c.z], i * 3);
    rect.set(rectOf(s), i * 4);
    size.set([w, h, s.ax, s.ay], i * 4);
    stem.set(c.head ? [c.H, c.lx, c.lz, c.flex] : [0, 0, 0, 0.16 * (h / 0.8)], i * 4);
    misc.set([c.bright, c.head ? 0 : c.yaw, c.roll || 0, 0], i * 4);
  });

  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(pos, 3));
  g.setAttribute('iRect', new THREE.InstancedBufferAttribute(rect, 4));
  g.setAttribute('iSize', new THREE.InstancedBufferAttribute(size, 4));
  g.setAttribute('iStem', new THREE.InstancedBufferAttribute(stem, 4));
  g.setAttribute('iMisc', new THREE.InstancedBufferAttribute(misc, 4));
  g.instanceCount = n;

  const m = new THREE.ShaderMaterial({
    vertexShader: cardVert,
    fragmentShader: cardFrag,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: sharedWindUniforms.uTime,
      uWindStrength: sharedWindUniforms.uWindStrength,
      uNightMix: sharedWindUniforms.uNightMix,
      uFogColor: sharedWindUniforms.uFogColor,
      uFogDensity: sharedWindUniforms.uFogDensity,
      uSun: { value: sunDir },
      uMap: { value: tex },
    },
  });
  m.alphaToCoverage = true;
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}

function buildStemMesh(stems, sunDir) {
  const base = new THREE.PlaneGeometry(1, 1, 1, 8);
  base.translate(0.5, 0.5, 0);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.attributes.position);
  g.setAttribute('uv', base.attributes.uv);

  const n = stems.length;
  const pos = new Float32Array(n * 3);
  const stem = new Float32Array(n * 4);
  const look = new Float32Array(n * 2);

  stems.forEach((s, i) => {
    pos.set([s.x, s.y - 0.02, s.z], i * 3);
    stem.set([s.H, s.lx, s.lz, s.flex], i * 4);
    look.set([s.thick, s.tint], i * 2);
  });

  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(pos, 3));
  g.setAttribute('iStem', new THREE.InstancedBufferAttribute(stem, 4));
  g.setAttribute('iLook', new THREE.InstancedBufferAttribute(look, 2));
  g.instanceCount = n;

  const m = new THREE.ShaderMaterial({
    vertexShader: stemVert,
    fragmentShader: stemFrag,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: sharedWindUniforms.uTime,
      uWindStrength: sharedWindUniforms.uWindStrength,
      uNightMix: sharedWindUniforms.uNightMix,
      uFogColor: sharedWindUniforms.uFogColor,
      uFogDensity: sharedWindUniforms.uFogDensity,
      uSun: { value: sunDir },
    },
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}

export function PhotoFlowers({ flowerCount = 24000, leafCount = 13000 }) {
  const tex = useLoader(THREE.TextureLoader, '/garden/atlas.webp');

  const { cardObj, stemObj, heads } = useMemo(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    const sunDir = SUN_DIRECTION.clone();
    const planted = plantPhotoGarden(flowerCount, leafCount);
    return {
      cardObj: buildCardMesh(planted.cards, tex, sunDir),
      stemObj: buildStemMesh(planted.stems, sunDir),
      heads: planted.heads,
    };
  }, [tex, flowerCount, leafCount]);

  useEffect(() => {
    setFlowerAnchors(heads, 'photo');
    return () => setFlowerAnchors([], 'photo');
  }, [heads]);

  return (
    <group name="photo-flowers">
      <primitive object={stemObj} />
      <primitive object={cardObj} />
    </group>
  );
}
