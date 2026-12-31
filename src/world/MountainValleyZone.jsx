import React, { useMemo, useRef, useEffect } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import * as THREE from 'three';
import { getPathCenterX, getTerrainHeight, GARDEN_END_Z, VALLEY_END_Z } from './PathCurve';
import { createRNG } from './mathUtils';
import { sharedWindUniforms, safeColorGLSL } from '../shaders/windGLSL';

// Paint a graceful organic pink sakura / cherry blossom TREE (dark curved trunk + layered blossom canopy!)
function createCherryTreeTexture() {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);

  const rng = createRNG(8821);

  // Dark gnarled curved wooden trunk
  ctx.strokeStyle = '#2d1e28';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawBranch = (x1, y1, cx, cy, x2, y2, w) => {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(cx, cy, x2, y2);
    ctx.stroke();
  };

  drawBranch(256, 512, 244, 385, 258, 255, 28);
  drawBranch(254, 345, 195, 295, 128, 225, 15);
  drawBranch(258, 332, 316, 288, 384, 218, 14);
  drawBranch(254, 275, 215, 210, 178, 148, 11);
  drawBranch(260, 272, 302, 208, 336, 142, 10);
  drawBranch(195, 280, 130, 255, 86, 205, 8);
  drawBranch(318, 272, 382, 248, 424, 198, 8);

  // Layered lush pink sakura blossom canopy puffs (deep rose shadow -> warm sunset-kissed peach-pink tips)
  const canopyCenters = [
    [256, 155, 92],
    [172, 185, 76],
    [340, 182, 78],
    [118, 222, 64],
    [394, 218, 66],
    [224, 122, 66],
    [292, 124, 66],
    [256, 212, 70],
  ];

  for (const [bx, by, rad] of canopyCenters) {
    const count = 26;
    for (let i = 0; i < count; i++) {
      const ang = rng() * Math.PI * 2;
      const dist = Math.pow(rng(), 0.72) * rad;
      const px = bx + Math.cos(ang) * dist;
      const py = by + Math.sin(ang) * dist * 0.72;
      const r = 13 + rng() * 17;
      const tone = rng();
      const shade = py < by ? 0.12 : -0.05;
      if (tone < 0.32) ctx.fillStyle = shade > 0 ? '#ffc4dc' : '#f29bc0';
      else if (tone < 0.68) ctx.fillStyle = shade > 0 ? '#ffdae9' : '#e481ad';
      else ctx.fillStyle = shade > 0 ? '#ffe7d9' : '#f5b1ca';
      ctx.globalAlpha = 0.86 + rng() * 0.14;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle bright sunlit rim sparkles along upper blossom crowns
  ctx.globalAlpha = 0.65;
  ctx.fillStyle = '#fff0ea';
  for (let i = 0; i < 48; i++) {
    const px = 115 + rng() * 282;
    const py = 78 + rng() * 125;
    ctx.beginPath();
    ctx.arc(px, py, 3 + rng() * 5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const riverVertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vFogDepth;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vec4 mv = viewMatrix * wp;
    vFogDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const riverFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uNightMix;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vFogDepth;

  ${safeColorGLSL}

  vec3 toLinear(vec3 s) { return pow(max(s, vec3(0.0)), vec3(2.2)); }

  void main() {
    // Bank-to-center gradient: calm deep twilight blue-teal edges -> glowing sky-reflective center
    float center = 1.0 - abs(vUv.x * 2.0 - 1.0);
    float centerBand = pow(clamp(center, 0.0, 1.0), 1.45);

    vec3 bankSunset = toLinear(vec3(0.24, 0.34, 0.56));
    vec3 midSunset  = toLinear(vec3(0.68, 0.52, 0.72));
    vec3 glowSunset = toLinear(vec3(1.0, 0.72, 0.52));

    vec3 bankNight = toLinear(vec3(0.10, 0.16, 0.32));
    vec3 midNight  = toLinear(vec3(0.26, 0.42, 0.70));
    vec3 glowNight = toLinear(vec3(0.66, 0.80, 1.0));

    vec3 bank = mix(bankSunset, bankNight, uNightMix);
    vec3 mid  = mix(midSunset, midNight, uNightMix);
    vec3 glow = mix(glowSunset, glowNight, uNightMix);

    vec3 col = mix(bank, mid, smoothstep(0.0, 0.65, center));
    col = mix(col, glow, pow(centerBand, 2.2) * 0.72);

    // Gentle flowing animated horizontal water ripples catching sunlight / moonlight
    float w1 = sin(vUv.y * 26.0 - uTime * 1.15 + sin(vUv.x * 12.0) * 1.4);
    float w2 = sin(vUv.y * 44.0 - uTime * 1.65 - vUv.x * 14.0);
    float sparkle = pow(clamp(w1 * 0.5 + w2 * 0.5, 0.0, 1.0), 3.6) * centerBand;
    vec3 glintCol = mix(toLinear(vec3(1.0, 0.86, 0.64)), toLinear(vec3(0.82, 0.90, 1.0)), uNightMix);
    col += glintCol * sparkle * 0.65;

    // Matching exponential haze fog so distant river dissolves smoothly into sunset/night mist
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    // Soft feathered alpha at very edges so water hugs grassy banks organically
    float edgeAlpha = smoothstep(0.0, 0.16, center);
    gl_FragColor = vec4(safeColor(col, bank), 0.9 * edgeAlpha);
  }
`;

// Seamless 150-meter Sunset Mountain Valley Zone (z = 112..268m) living inside the SAME <Canvas>
// as the Flower Garden & Cliffside Bench — ZERO WebGL context switches, ZERO blank screens!
export function MountainValleyZone() {
  const [lotusTex, lanternTex, bflyTex] = useLoader(THREE.TextureLoader, [
    '/assets/lotus.png',
    '/assets/lantern.png',
    '/assets/butterfly.png',
  ]);

  const cherryTreeTex = useMemo(() => createCherryTreeTexture(), []);

  useEffect(() => {
    [lotusTex, lanternTex, bflyTex].forEach((t) => {
      if (t) {
        t.colorSpace = THREE.SRGBColorSpace;
        t.needsUpdate = true;
      }
    });
  }, [lotusTex, lanternTex, bflyTex]);

  const lanternsRef = useRef([]);
  const bfliesRef = useRef([]);

  const riverMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: riverVertexShader,
        fragmentShader: riverFragmentShader,
        uniforms: {
          uTime: sharedWindUniforms.uTime,
          uNightMix: sharedWindUniforms.uNightMix,
          uFogColor: sharedWindUniforms.uFogColor,
          uFogDensity: sharedWindUniforms.uFogDensity,
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    []
  );

  // 1) Shimmering winding river ribbon running down the full 330m valley floor (z = 238..594)
  // Tapers softly at both ends so walking out of the Flower Garden & up to the Cliff feels seamless!
  const riverGeo = useMemo(() => {
    const startZ = GARDEN_END_Z - 12;
    const endZ = VALLEY_END_Z + 14;
    const len = endZ - startZ;
    const segs = 220;
    const verts = [];
    const uvs = [];
    const idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const z = startZ + t * len;
      const cx = getPathCenterX(z);
      const enterTaper = Math.min(1, Math.max(0, (z - startZ) / 18));
      const exitTaper = Math.min(1, Math.max(0, (endZ - z) / 22));
      const taper = Math.sin(enterTaper * Math.PI * 0.5) * Math.sin(exitTaper * Math.PI * 0.5);
      const halfW = (0.8 + (3.8 + Math.sin(z * 0.045) * 1.1) * taper);
      const y = -0.22 + (1 - taper) * 0.04;
      verts.push(cx - halfW, y, z, cx + halfW, y, z);
      uvs.push(0, t * 28, 1, t * 28);
      if (i < segs) {
        const a = i * 2;
        // Counter-clockwise winding viewed from +Y so normal points UP
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, []);

  // 2) Green lily pads scattered organically across the full 330m river
  const { padGeo, padMat, padMatrices, padCount } = useMemo(() => {
    const rng = createRNG(4041);
    const geo = new THREE.CircleGeometry(0.45, 14, 0.12, Math.PI * 1.88);
    geo.rotateX(-Math.PI / 2);

    const startZ = GARDEN_END_Z - 4;
    const spanZ = VALLEY_END_Z - GARDEN_END_Z + 8;
    const max = 480;
    const mats = new Float32Array(max * 16);
    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < max; i++) {
      const z = startZ + rng() * spanZ;
      const cx = getPathCenterX(z);
      const x = cx + (rng() - 0.5) * 7.2;
      dummy.position.set(x, -0.19, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const sc = 0.65 + rng() * 0.95;
      dummy.scale.set(sc, 1, sc * (0.9 + rng() * 0.18));
      dummy.updateMatrix();
      dummy.matrix.toArray(mats, placed * 16);
      placed++;
    }
    const mat = new THREE.MeshStandardMaterial({
      color: '#2e5e3e',
      emissive: '#162820',
      emissiveIntensity: 0.45,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });
    return { padGeo: geo, padMat: mat, padMatrices: mats, padCount: placed };
  }, []);

  const padRef = useRef();
  useEffect(() => {
    if (padRef.current) {
      padRef.current.instanceMatrix.array.set(padMatrices);
      padRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [padMatrices]);

  // 3) Painted golden-rimmed pink lotus blossoms sitting on the river
  const lotuses = useMemo(() => {
    const rng = createRNG(4042);
    const list = [];
    const startZ = GARDEN_END_Z - 2;
    const spanZ = VALLEY_END_Z - GARDEN_END_Z + 4;
    for (let i = 0; i < 180; i++) {
      const z = startZ + rng() * spanZ;
      const cx = getPathCenterX(z);
      const x = cx + (rng() - 0.5) * 6.8;
      const sc = 0.65 + rng() * 0.55;
      list.push({ pos: [x, -0.02 + sc * 0.14, z], scale: [sc, sc * 0.85, 1] });
    }
    return list;
  }, []);

  // 4) Lush painted pink cherry blossom TREES lining both riverbanks (full curved trunks + canopies!)
  const cherryTrees = useMemo(() => {
    const rng = createRNG(4043);
    const list = [];
    const startZ = GARDEN_END_Z - 14;
    const spanZ = VALLEY_END_Z - GARDEN_END_Z + 38;
    const count = 92;
    for (let i = 0; i < count; i++) {
      const z = startZ + (i / count) * spanZ + (rng() - 0.5) * 3.5;
      const side = i % 2 === 0 ? -1 : 1;
      const cx = getPathCenterX(z);
      const x = cx + side * (6.2 + rng() * 11.5);
      const y = getTerrainHeight(x, z);
      const h = 6.2 + rng() * 3.2;
      // Anchor trunk base firmly onto the bank height (h * 0.48 above ground)
      list.push({ pos: [x, y + h * 0.48 - 0.25, z], scale: [h * 0.96, h, 1] });
    }
    return list;
  }, []);

  // 5) Towering pine forest slopes framing the valley canyon walls right up toward the cliff ridge
  const { pineGeo, pineMat, pineMatrices, pineCount } = useMemo(() => {
    const rng = createRNG(4044);
    const g = new THREE.ConeGeometry(1.5, 6.2, 6);
    g.translate(0, 3.1, 0);

    const startZ = GARDEN_END_Z - 14;
    const spanZ = VALLEY_END_Z - GARDEN_END_Z + 76;
    const max = 620;
    const mats = new Float32Array(max * 16);
    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < max; i++) {
      const z = startZ + rng() * spanZ;
      const side = i % 2 === 0 ? -1 : 1;
      const cx = getPathCenterX(z);
      const x = cx + side * (16.5 + rng() * 36.0);
      const y = getTerrainHeight(x, z) - 0.4;
      const sc = 0.85 + rng() * 1.45;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(sc * 0.9, sc * (0.9 + rng() * 0.5), sc * 0.9);
      dummy.updateMatrix();
      dummy.matrix.toArray(mats, placed * 16);
      placed++;
    }
    const mat = new THREE.MeshStandardMaterial({
      color: '#20323e',
      emissive: '#191426',
      emissiveIntensity: 0.42,
      roughness: 0.92,
    });
    return { pineGeo: g, pineMat: mat, pineMatrices: mats, pineCount: placed };
  }, []);

  const pineRef = useRef();
  useEffect(() => {
    if (pineRef.current) {
      pineRef.current.instanceMatrix.array.set(pineMatrices);
      pineRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [pineMatrices]);

  // 6) Warm floating painted sky lanterns rising gently across the valley sunset sky
  const valleyLanterns = useMemo(() => {
    const rng = createRNG(4045);
    const list = [];
    const startZ = GARDEN_END_Z + 4;
    const spanZ = VALLEY_END_Z - GARDEN_END_Z + 12;
    for (let i = 0; i < 76; i++) {
      const z = startZ + rng() * spanZ;
      const cx = getPathCenterX(z);
      const x = cx + (rng() - 0.5) * 32;
      const baseY = 1.6 + rng() * 11.5;
      list.push({
        x,
        baseY,
        z,
        speed: 0.25 + rng() * 0.35,
        phase: rng() * 6.28,
        scale: 0.72 + rng() * 0.75,
      });
    }
    return list;
  }, []);

  // 7) Fluttering painted valley butterflies gliding low over the river
  const valleyButterflies = useMemo(() => {
    const rng = createRNG(4046);
    const list = [];
    const startZ = GARDEN_END_Z + 2;
    const spanZ = VALLEY_END_Z - GARDEN_END_Z + 2;
    for (let i = 0; i < 42; i++) {
      const z = startZ + rng() * spanZ;
      const cx = getPathCenterX(z);
      list.push({
        cx,
        cz: z,
        rx: 1.5 + rng() * 3.8,
        rz: 1.5 + rng() * 3.2,
        y: 0.8 + rng() * 1.8,
        phase: rng() * 6.28,
        speed: 0.45 + rng() * 0.45,
        scale: 0.32 + rng() * 0.2,
      });
    }
    return list;
  }, []);

  // Animate rising lanterns & fluttering butterflies (water shimmer runs on GPU via riverMat shader!)
  useFrame((state) => {
    const t = state.clock.getElapsedTime();

    for (let i = 0; i < valleyLanterns.length; i++) {
      const l = valleyLanterns[i];
      const sp = lanternsRef.current[i];
      if (!sp) continue;
      const y = ((l.baseY + t * l.speed) % 16.5) + 1.2;
      sp.position.set(l.x + Math.sin(t * 0.5 + l.phase) * 0.85, y, l.z);
    }

    for (let i = 0; i < valleyButterflies.length; i++) {
      const b = valleyButterflies[i];
      const sp = bfliesRef.current[i];
      if (!sp) continue;
      sp.position.set(
        b.cx + Math.cos(t * b.speed + b.phase) * b.rx,
        b.y + Math.sin(t * 2.4 + b.phase) * 0.28,
        b.cz + Math.sin(t * b.speed + b.phase) * b.rz
      );
    }
  });

  return (
    <group name="mountain-valley-zone">
      {/* Shimmering reflective sunset-to-moonlit winding river */}
      <mesh geometry={riverGeo} material={riverMat} />

      {/* Lily pads */}
      <instancedMesh ref={padRef} args={[padGeo, padMat, padCount]} frustumCulled={false} />

      {/* Painted golden-rimmed pink lotus blossoms */}
      {lotuses.map((lt, i) => (
        <sprite key={`lot-${i}`} position={lt.pos} scale={lt.scale}>
          <spriteMaterial map={lotusTex} transparent alphaTest={0.08} />
        </sprite>
      ))}

      {/* Painted pink cherry blossom trees (dark trunks + full sakura canopies) flanking riverbanks */}
      {cherryTrees.map((ct, i) => (
        <sprite key={`ch-${i}`} position={ct.pos} scale={ct.scale}>
          <spriteMaterial map={cherryTreeTex} transparent alphaTest={0.14} />
        </sprite>
      ))}

      {/* Towering pine-covered valley walls */}
      <instancedMesh ref={pineRef} args={[pineGeo, pineMat, pineCount]} frustumCulled={false} />

      {/* Rising glowing painted sky lanterns */}
      {valleyLanterns.map((vl, i) => (
        <sprite
          key={`vlan-${i}`}
          ref={(el) => {
            lanternsRef.current[i] = el;
          }}
          position={[vl.x, vl.baseY, vl.z]}
          scale={[vl.scale, vl.scale * 1.25, 1]}
        >
          <spriteMaterial map={lanternTex} transparent depthWrite={false} />
        </sprite>
      ))}

      {/* Fluttering painted butterflies */}
      {valleyButterflies.map((vb, i) => (
        <sprite
          key={`vbf-${i}`}
          ref={(el) => {
            bfliesRef.current[i] = el;
          }}
          position={[vb.cx, vb.y, vb.cz]}
          scale={[vb.scale, vb.scale, 1]}
        >
          <spriteMaterial map={bflyTex} transparent alphaTest={0.1} />
        </sprite>
      ))}
    </group>
  );
}
