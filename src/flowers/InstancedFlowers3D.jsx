import React, { useMemo, useRef, useEffect } from 'react';
import * as THREE from 'three';
import {
  getDistanceToPath,
  getPathCenterX,
  getTerrainHeight,
  PATH_LENGTH_Z,
  SUN_DIRECTION,
  FOG_COLOR,
  FOG_DENSITY,
} from '../world/PathCurve';
import { createRNG, fbm2D } from '../world/mathUtils';
import { windGLSL, safeColorGLSL, sharedWindUniforms } from '../shaders/windGLSL';
import { FLOWER_SPECIES, buildSpeciesGeometry } from './FlowerGeometries';
import { setFlowerAnchors } from './flowerRegistry';
import { useGardenStore } from '../state/useGardenStore';

const flowerVertexShader = /* glsl */ `
  attribute float aBend;

  varying vec3 vNormalW;
  varying vec3 vColor;
  varying vec3 vWorldPos;
  varying float vFogDepth;
  varying float vBend;

  ${windGLSL}

  void main() {
    #ifdef USE_INSTANCING_COLOR
      vColor = color * instanceColor;
    #else
      vColor = color;
    #endif

    vBend = aBend;

    vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);

    // Apply shared world-space wind so flowers, stems, leaves & grass sway as ONE meadow
    vec4 baseWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec3 wind = getWind(baseWorld.xyz, uTime, uWindStrength);
    worldPos.xyz += wind * aBend;

    // Transform normal properly to world space
    mat3 normalMat = mat3(modelMatrix) * mat3(instanceMatrix);
    vec3 n = normalMat * normal;
    float nLen = max(length(n), 0.0001);
    vNormalW = n / nLen;

    vWorldPos = worldPos.xyz;
    vec4 mvPos = viewMatrix * worldPos;
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const flowerFragmentShader = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uTranslucency;
  uniform vec3 uHighlightColor;
  uniform float uNightMix;

  varying vec3 vNormalW;
  varying vec3 vColor;
  varying vec3 vWorldPos;
  varying float vFogDepth;
  varying float vBend;

  ${safeColorGLSL}

  void main() {
    vec3 n = normalize(vNormalW);
    if (!gl_FrontFacing) n = -n;

    vec3 sunDir = normalize(uSunDir);
    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = max(length(toCam), 0.0001);
    vec3 viewDir = toCam / camDist;

    float ndl = max(dot(n, sunDir), 0.0);
    float hemi = n.y * 0.5 + 0.5;

    // Day: warm golden-hour sun & bounce
    vec3 dayAmbient = mix(vec3(0.24, 0.17, 0.09), vec3(0.45, 0.48, 0.62), hemi) * 0.85;
    vec3 dayLight   = vec3(1.0, 0.72, 0.40) * (ndl * 0.95 + 0.18);

    // Night: luminous silver-blue moonlight keeping petals enchanted & clearly visible
    vec3 nightAmbient = mix(vec3(0.08, 0.13, 0.24), vec3(0.22, 0.30, 0.52), hemi) * 0.92;
    vec3 nightLight   = vec3(0.62, 0.76, 1.0) * (ndl * 0.68 + 0.16);

    vec3 ambient  = mix(dayAmbient, nightAmbient, uNightMix);
    vec3 sunLight = mix(dayLight, nightLight, uNightMix);

    // Translucent backlighting: stained-glass amber (day) -> cool moonlit pearl glow (night)
    float backDot = pow(clamp(dot(-viewDir, sunDir), 0.0001, 1.0), 2.2);
    float through = pow(clamp(dot(-n, sunDir) * 0.5 + 0.5, 0.0001, 1.0), 1.4);
    float glow = uTranslucency * (0.35 + 1.05 * backDot) * through;

    // Gentle backlit rim
    float rim = pow(clamp(1.0 - max(dot(n, viewDir), 0.0), 0.0001, 1.0), 2.6);
    vec3 rimTint = mix(vec3(1.0, 0.74, 0.42), vec3(0.66, 0.82, 1.0), uNightMix);
    vec3 rimCol = rimTint * rim * (0.18 + 0.46 * backDot) * uTranslucency * mix(1.0, 0.82, uNightMix);

    float ao = mix(0.62, 1.05, smoothstep(0.0, 0.45, vBend));

    vec3 col = vColor * (ambient + sunLight) * ao;
    vec3 transTint = mix(vec3(1.05, 0.86, 0.62), vec3(0.76, 0.86, 1.12), uNightMix);
    col += vColor * transTint * glow * mix(0.62, 0.48, uNightMix);
    col += rimCol + uHighlightColor * 0.0;

    // Matching exponential haze fog
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    col = safeColor(col, vColor * 0.4);
    gl_FragColor = vec4(col, 1.0);
  }
`;

function createFlowerMaterial({ translucency = 0.72 }) {
  return new THREE.ShaderMaterial({
    vertexShader: flowerVertexShader,
    fragmentShader: flowerFragmentShader,
    uniforms: {
      uTime: sharedWindUniforms.uTime,
      uWindStrength: sharedWindUniforms.uWindStrength,
      uNightMix: sharedWindUniforms.uNightMix,
      uSunDir: { value: SUN_DIRECTION.clone() },
      uFogColor: sharedWindUniforms.uFogColor,
      uFogDensity: sharedWindUniforms.uFogDensity,
      uTranslucency: { value: translucency },
      uHighlightColor: { value: new THREE.Color('#000000') },
    },
    vertexColors: true,
    side: THREE.DoubleSide,
  });
}

function SpeciesMesh({ data, petalMat, structMat, onSelect, onHoverChange }) {
  const petalRef = useRef();
  const structRef = useRef();

  useEffect(() => {
    const pm = petalRef.current;
    const sm = structRef.current;
    if (!pm || !sm) return;

    const count = data.count;
    pm.instanceMatrix.array.set(data.matrices.subarray(0, count * 16));
    sm.instanceMatrix.array.set(data.matrices.subarray(0, count * 16));
    pm.instanceMatrix.needsUpdate = true;
    sm.instanceMatrix.needsUpdate = true;

    const tmpCol = new THREE.Color();
    for (let i = 0; i < count; i++) {
      tmpCol.fromArray(data.colors, i * 3);
      pm.setColorAt(i, tmpCol);
    }
    if (pm.instanceColor) pm.instanceColor.needsUpdate = true;

    pm.computeBoundingSphere();
    sm.computeBoundingSphere();
  }, [data]);

  const handlePointerDown = (e) => {
    // Fast single-event response (no duplicate onClick lag on mobile!)
    if (useGardenStore.getState().isWishOpen) return;
    e.stopPropagation();
    const id = e.instanceId;
    if (id !== undefined && data.items[id]) {
      window.__lastFlowerSelectAt = performance.now();
      onSelect(data.items[id]);
    }
  };

  const handlePointerMove = (e) => {
    // Skip expensive hover raycasting on touch screens so mobile taps feel instantaneous
    if (e.pointerType === 'touch' || useGardenStore.getState().isWishOpen) return;
    e.stopPropagation();
    const id = e.instanceId;
    if (id !== undefined && data.items[id]) {
      onHoverChange(data.items[id]);
    }
  };

  const handlePointerOut = (e) => {
    if (e.pointerType === 'touch') return;
    onHoverChange(null);
  };

  return (
    <group name={`species-${data.species.id}`}>
      <instancedMesh
        ref={petalRef}
        args={[data.petalGeo, petalMat, data.count]}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerOut={handlePointerOut}
        frustumCulled={false}
      />
      <instancedMesh
        ref={structRef}
        args={[data.structGeo, structMat, data.count]}
        frustumCulled={false}
      />
    </group>
  );
}

export function InstancedFlowers3D({ perSpecies = 300 }) {
  const setSelectedFlower = useGardenStore((s) => s.setSelectedFlower);
  const setHoveredFlower = useGardenStore((s) => s.setHoveredFlower);
  const markInteracted = useGardenStore((s) => s.markInteracted);

  const { petalMat, structMat, speciesDatasets, anchors } = useMemo(() => {
    const rng = createRNG(2026);
    const pMat = createFlowerMaterial({ translucency: 0.78 });
    const sMat = createFlowerMaterial({ translucency: 0.28 });

    const allAnchors = [];
    const datasets = [];
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();

    FLOWER_SPECIES.forEach((species, sIndex) => {
      const targetCount = Math.max(40, Math.round(perSpecies * species.densityWeight));
      const { petalGeo, structGeo } = buildSpeciesGeometry(species.id);

      const matrices = new Float32Array(targetCount * 16);
      const colors = new Float32Array(targetCount * 3);
      const items = [];

      let placed = 0;
      let attempts = 0;
      const maxAttempts = targetCount * 22;

      while (placed < targetCount && attempts < maxAttempts) {
        attempts++;

        // Focus lushly along the playable 120m winding path so blooms overflow on every side!
        const z = rng() * (PATH_LENGTH_Z + 18) - 4;
        const centerX = getPathCenterX(z);
        const side = rng() < 0.5 ? -1 : 1;
        const distBand = 0.48 + Math.pow(rng(), 1.48) * 14.5;
        const x = centerX + side * distBand;

        const dPath = getDistanceToPath(x, z);
        if (dPath < 0.48) continue;

        // Soft organic noise-based drifts per species so blooms cluster naturally!
        const drift = fbm2D(
          x * species.noiseScale + species.noiseOffset[0],
          z * species.noiseScale + species.noiseOffset[1],
          3
        );
        if (drift < species.threshold * 0.9 && rng() > 0.22) continue;

        const groundY = getTerrainHeight(x, z);
        const scale = (0.72 + rng() * 0.48) * (drift > 0.62 ? 1.08 : 0.96);

        dummy.position.set(x, groundY - 0.02, z);
        dummy.rotation.set(
          (rng() - 0.5) * 0.16,
          rng() * Math.PI * 2,
          (rng() - 0.5) * 0.16
        );
        dummy.scale.set(scale, scale, scale);
        dummy.updateMatrix();
        dummy.matrix.toArray(matrices, placed * 16);

        // Dominant drift color with delicate natural variation
        const palIdx =
          Math.floor(
            Math.abs(fbm2D(x * 0.05 + sIndex * 7, z * 0.05, 2) * species.palette.length + (rng() - 0.5) * 1.5)
          ) % species.palette.length;
        const hex = species.palette[palIdx];
        tmpColor.set(hex);
        tmpColor.offsetHSL((rng() - 0.5) * 0.025, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.06);
        tmpColor.toArray(colors, placed * 3);

        const headPos = new THREE.Vector3(x, groundY + species.headOffset * scale, z);
        items.push({
          id: `${species.id}-${placed}`,
          species: species.name,
          latin: species.latin,
          note: species.note,
          color: `#${tmpColor.getHexString()}`,
          position: headPos,
          scale,
          height: species.height * scale,
        });

        // Register a generous sampling of near-path blooms for butterfly landings
        if (dPath < 10.5 && placed % 2 === 0) {
          allAnchors.push({
            x,
            y: groundY + species.headOffset * scale,
            z,
            baseX: x,
            baseZ: z,
            species: species.id,
          });
        }

        placed++;
      }

      datasets.push({
        species,
        petalGeo,
        structGeo,
        matrices,
        colors,
        items,
        count: placed,
      });
    });

    return { petalMat: pMat, structMat: sMat, speciesDatasets: datasets, anchors: allAnchors };
  }, [perSpecies]);

  useEffect(() => {
    setFlowerAnchors(anchors);
  }, [anchors]);

  const handleSelect = (flower) => {
    if (useGardenStore.getState().isWishOpen) return;
    markInteracted();
    setSelectedFlower(flower);
  };

  const handleHover = (flower) => {
    if (useGardenStore.getState().isWishOpen) return;
    setHoveredFlower(flower);
    if (typeof document !== 'undefined') {
      document.body.style.cursor = flower ? 'pointer' : 'default';
    }
  };

  return (
    <group name="flowers-3d-near">
      {speciesDatasets.map((data) => (
        <SpeciesMesh
          key={data.species.id}
          data={data}
          petalMat={petalMat}
          structMat={structMat}
          onSelect={handleSelect}
          onHoverChange={handleHover}
        />
      ))}
    </group>
  );
}
