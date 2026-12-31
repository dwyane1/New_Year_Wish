import React, { useMemo, useRef, useEffect } from 'react';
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

// Paint ONE shared 4x2 botanical flower texture atlas (1024x512) with transparent backgrounds
// so mid-field cards blend seamlessly with near 3D flowers with just ONE draw call!
function createFlowerAtlasTexture() {
  const cols = 4;
  const rows = 2;
  const cell = 256;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const drawStem = (cx, botY, topY, sway = 0) => {
    ctx.strokeStyle = '#3f6327';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, botY);
    ctx.quadraticCurveTo(cx + sway, (botY + topY) * 0.52, cx + sway * 0.5, topY);
    ctx.stroke();

    // Small leaves along stem
    ctx.fillStyle = '#476e2c';
    ctx.beginPath();
    ctx.ellipse(cx - 24, botY - 68, 28, 10, -0.5, 0, Math.PI * 2);
    ctx.ellipse(cx + 22, botY - 96, 26, 9, 0.45, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawRadialBloom = (cx, cy, petals, outerR, widthR, color, centerColor, centerR, notch = false) => {
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < petals; i++) {
      ctx.save();
      ctx.rotate((i / petals) * Math.PI * 2);
      const grad = ctx.createRadialGradient(0, -outerR * 0.4, 4, 0, -outerR * 0.5, outerR * 0.8);
      grad.addColorStop(0, '#fff7ed');
      grad.addColorStop(0.25, color);
      grad.addColorStop(1, color);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-widthR, -outerR * 0.65, notch ? -widthR * 0.35 : 0, -outerR);
      if (notch) {
        ctx.lineTo(0, -outerR * 0.88);
        ctx.lineTo(widthR * 0.35, -outerR);
      }
      ctx.quadraticCurveTo(widthR, -outerR * 0.65, 0, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = centerColor;
    ctx.beginPath();
    ctx.arc(0, 0, centerR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  FLOWER_SPECIES.forEach((sp, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const ox = col * cell;
    const oy = row * cell;
    const cx = ox + cell * 0.5;
    const botY = oy + cell - 8;

    if (sp.id === 'cosmos') {
      drawStem(cx, botY, oy + 92, 14);
      drawRadialBloom(cx + 7, oy + 86, 8, 66, 28, '#f598b3', '#e5b12e', 16, true);
    } else if (sp.id === 'poppy') {
      drawStem(cx, botY, oy + 98, -12);
      drawRadialBloom(cx - 6, oy + 92, 5, 62, 42, '#e2533f', '#281c1f', 18);
    } else if (sp.id === 'daisy') {
      drawStem(cx, botY, oy + 106, 8);
      drawRadialBloom(cx + 4, oy + 100, 13, 56, 14, '#fffdf5', '#f2b71d', 18);
    } else if (sp.id === 'lavender') {
      [-34, 0, 32].forEach((dx, k) => {
        drawStem(cx + dx, botY, oy + 76 + k * 8, dx * 0.2);
        for (let r = 0; r < 7; r++) {
          ctx.fillStyle = r % 2 === 0 ? '#916fd1' : '#a788e3';
          ctx.beginPath();
          ctx.ellipse(cx + dx + (r % 2 ? -6 : 6), oy + 52 + r * 14, 15 - r * 0.6, 11, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    } else if (sp.id === 'sunflower') {
      drawStem(cx, botY, oy + 86, 10);
      drawRadialBloom(cx + 5, oy + 80, 15, 72, 18, '#ffb703', '#3b2210', 30);
    } else if (sp.id === 'iris') {
      drawStem(cx, botY, oy + 100, -8);
      ctx.save();
      ctx.translate(cx - 4, oy + 96);
      ctx.fillStyle = '#5c63d6';
      [-28, 0, 28].forEach((dx, k) => {
        ctx.beginPath();
        ctx.ellipse(dx, k === 1 ? -32 : -18, 22, 38, dx * 0.015, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = '#7c6ee6';
      [-34, 34].forEach((dx) => {
        ctx.beginPath();
        ctx.ellipse(dx, 14, 24, 32, dx * 0.02, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = '#f2be30';
      ctx.beginPath();
      ctx.arc(0, -4, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (sp.id === 'tulip') {
      drawStem(cx, botY, oy + 104, 6);
      ctx.save();
      ctx.translate(cx + 3, oy + 90);
      ctx.fillStyle = '#faf7f1';
      ctx.beginPath();
      ctx.ellipse(-18, 0, 24, 46, -0.25, 0, Math.PI * 2);
      ctx.ellipse(18, 0, 24, 46, 0.25, 0, Math.PI * 2);
      ctx.ellipse(0, -4, 26, 48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else {
      [-40, 0, 40].forEach((dx, k) => {
        const yOff = k === 1 ? 112 : 128;
        drawStem(cx + dx, botY, oy + yOff, dx * 0.15);
        drawRadialBloom(cx + dx, oy + yOff - 4, 5, 30, 16, k === 0 ? '#ffd85c' : k === 1 ? '#f8c4d4' : '#b2cef5', '#e5b02c', 8);
      });
    }
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const atlasVertexShader = /* glsl */ `
  attribute vec3 aOffset;
  attribute vec2 aScale;
  attribute vec2 aTile;
  attribute vec3 aTint;

  varying vec2 vUv;
  varying vec3 vTint;
  varying vec3 vWorldPos;
  varying float vFogDepth;

  ${windGLSL}

  void main() {
    // Cylindrical upright billboard (rotates around Y axis toward camera only!)
    vec3 toCam = cameraPosition - aOffset;
    toCam.y = 0.0;
    float lenXZ = max(length(toCam), 0.0001);
    vec3 forward = toCam / lenXZ;
    vec3 right = vec3(forward.z, 0.0, -forward.x);

    vec3 localPos = right * (position.x * aScale.x) + vec3(0.0, position.y * aScale.y, 0.0);
    vec3 worldPos = aOffset + localPos;

    float bend = uv.y * uv.y;
    vec3 wind = getWind(aOffset, uTime, uWindStrength);
    worldPos += wind * bend;

    // Select sprite cell inside the shared 4x2 atlas
    vUv = vec2(
      (aTile.x + uv.x) * 0.25,
      (aTile.y + uv.y) * 0.5
    );
    vTint = aTint;
    vWorldPos = worldPos;

    vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const atlasFragmentShader = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNightMix;

  varying vec2 vUv;
  varying vec3 vTint;
  varying vec3 vWorldPos;
  varying float vFogDepth;

  ${safeColorGLSL}

  void main() {
    vec4 tex = texture2D(uAtlas, vUv);
    if (tex.a < 0.36) discard;

    vec3 dayCol = tex.rgb * vTint;
    vec3 nightCol = dayCol * vec3(0.36, 0.48, 0.78);
    vec3 col = mix(dayCol, nightCol, uNightMix);

    vec3 toCam = cameraPosition - vWorldPos;
    float d = max(length(toCam), 0.0001);
    vec3 viewDir = -toCam / d;
    float backDot = pow(clamp(dot(viewDir, normalize(uSunDir)), 0.0001, 1.0), 2.5);
    col *= 0.92 + 0.22 * vUv.y;
    vec3 backCol = mix(pow(vec3(1.0, 0.78, 0.46), vec3(2.2)), pow(vec3(0.68, 0.82, 1.0), vec3(2.2)), uNightMix);
    col += col * backCol * backDot * mix(0.52, 0.42, uNightMix);

    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    col = safeColor(col, vTint * 0.4);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function FlowerAtlasCards({ count = 11000 }) {
  const meshRef = useRef();

  const { geometry, material, actualCount } = useMemo(() => {
    const rng = createRNG(6060);
    const atlasTex = createFlowerAtlasTexture();

    const baseGeo = new THREE.PlaneGeometry(1, 1);
    baseGeo.translate(0, 0.5, 0); // pivot at ground stem base

    const offsets = new Float32Array(count * 3);
    const scales = new Float32Array(count * 2);
    const tiles = new Float32Array(count * 2);
    const tints = new Float32Array(count * 3);

    const tmpCol = new THREE.Color();
    let placed = 0;
    let attempts = 0;

    while (placed < count && attempts < count * 5) {
      attempts++;

      const z = rng() * (GARDEN_END_Z + 22) - 14;
      const centerX = getPathCenterX(z);
      const side = rng() < 0.5 ? -1 : 1;
      const spread = 2.8 + Math.pow(rng(), 1.25) * 48;
      const x = centerX + side * spread;

      if (z > GARDEN_END_Z - 12 && Math.abs(x - centerX) < 5.4) continue;
      const dPath = getDistanceToPath(x, z);
      if (dPath < 2.6) continue;

      const spIdx = Math.floor(rng() * FLOWER_SPECIES.length);
      const sp = FLOWER_SPECIES[spIdx];

      const drift = fbm2D(
        x * sp.noiseScale + sp.noiseOffset[0],
        z * sp.noiseScale + sp.noiseOffset[1],
        2
      );
      if (drift < sp.threshold * 0.86 && rng() > 0.25) continue;

      const y = getTerrainHeight(x, z) - 0.02;
      const h = sp.height * (0.85 + rng() * 0.45);
      const w = h * 0.72;

      offsets[placed * 3] = x;
      offsets[placed * 3 + 1] = y;
      offsets[placed * 3 + 2] = z;

      scales[placed * 2] = w;
      scales[placed * 2 + 1] = h;

      // Canvas atlas UV y=0 is bottom row (row 1), y=1 is top row (row 0)
      const col = spIdx % 4;
      const row = Math.floor(spIdx / 4);
      tiles[placed * 2] = col;
      tiles[placed * 2 + 1] = 1 - row;

      // Subtle tint variation preserving painted atlas hue
      tmpCol.setHSL(0.0, 0.0, 0.92 + rng() * 0.16);
      if (sp.id === 'cosmos' || sp.id === 'meadow') {
        const palHex = sp.palette[Math.floor(rng() * sp.palette.length)];
        tmpCol.set(palHex).lerp(new THREE.Color('#ffffff'), 0.45);
      }
      tints[placed * 3] = tmpCol.r;
      tints[placed * 3 + 1] = tmpCol.g;
      tints[placed * 3 + 2] = tmpCol.b;

      placed++;
    }

    const geo = new THREE.InstancedBufferGeometry();
    geo.index = baseGeo.index;
    geo.attributes.position = baseGeo.attributes.position;
    geo.attributes.uv = baseGeo.attributes.uv;
    geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets.subarray(0, placed * 3), 3));
    geo.setAttribute('aScale', new THREE.InstancedBufferAttribute(scales.subarray(0, placed * 2), 2));
    geo.setAttribute('aTile', new THREE.InstancedBufferAttribute(tiles.subarray(0, placed * 2), 2));
    geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints.subarray(0, placed * 3), 3));
    geo.instanceCount = placed;
    baseGeo.dispose();

    const mat = new THREE.ShaderMaterial({
      vertexShader: atlasVertexShader,
      fragmentShader: atlasFragmentShader,
      uniforms: {
        uAtlas: { value: atlasTex },
        uTime: sharedWindUniforms.uTime,
        uWindStrength: sharedWindUniforms.uWindStrength,
        uNightMix: sharedWindUniforms.uNightMix,
        uSunDir: { value: SUN_DIRECTION.clone() },
        uFogColor: sharedWindUniforms.uFogColor,
        uFogDensity: sharedWindUniforms.uFogDensity,
      },
      side: THREE.DoubleSide,
    });

    return { geometry: geo, material: mat, actualCount: placed };
  }, [count]);

  useEffect(() => {
    if (meshRef.current) {
      meshRef.current.count = actualCount;
    }
  }, [actualCount]);

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      frustumCulled={false}
      name="flowers-atlas-mid"
    />
  );
}
