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
import { FLOWER_SPECIES, buildSpeciesGeometry } from './FlowerGeometries';
import { setFlowerAnchors } from './flowerRegistry';
import { useGardenStore } from '../state/useGardenStore';

const flowerVertexShader = /* glsl */ `
  attribute float aK;
  attribute float aPetal;
  attribute vec3 aTint;

  varying vec3 vNormalW;
  varying vec3 vColor;
  varying vec3 vWorldPos;
  varying float vFogDepth;
  varying float vK;
  varying float vPetal;

  ${windGLSL}

  void main() {
    #ifdef USE_INSTANCING_COLOR
      vColor = color * instanceColor * mix(vec3(1.0), aTint, aPetal);
    #else
      vColor = color * mix(vec3(1.0), aTint, aPetal);
    #endif

    vK = aK;
    vPetal = aPetal;

    vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vec4 baseWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec3 wind = getWind(baseWorld.xyz, uTime, uWindStrength);
    float bend = aK * aK * (0.65 + 0.55 * length(instanceMatrix[1].xyz));
    worldPos.xyz += wind * bend;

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
  uniform float uNightMix;

  varying vec3 vNormalW;
  varying vec3 vColor;
  varying vec3 vWorldPos;
  varying float vFogDepth;
  varying float vK;
  varying float vPetal;

  ${safeColorGLSL}

  void main() {
    vec3 n = normalize(vNormalW);
    if (!gl_FrontFacing) n = -n;

    vec3 sunDir = normalize(uSunDir);
    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = max(length(toCam), 0.0001);
    vec3 viewDir = toCam / camDist;

    // Soft velvety wrap-diffuse lighting matching the real photographic poppies & cosmos!
    float ndlRaw = dot(n, sunDir);
    float ndl = smoothstep(-0.35, 1.0, ndlRaw);
    float hemi = n.y * 0.5 + 0.5;

    // Gentle crevice depth + subtle velvety sheen
    float fresnel = pow(clamp(1.0 - max(dot(n, viewDir), 0.0), 0.0, 1.0), 2.8);
    float cupAO = mix(0.46, 1.04, smoothstep(0.05, 0.72, vK)) * mix(0.82, 1.08, hemi);

    // Slightly soften overly neon 3D petal hues so they blend organically beside photo flowers
    float luma = dot(vColor, vec3(0.299, 0.587, 0.114));
    vec3 naturalCol = mix(vec3(luma), vColor, mix(0.76, 0.92, 1.0 - vPetal));

    // Day: warm sunlit golden-hour grade with rich shaded undersides
    vec3 dayAmb   = mix(vec3(0.14, 0.11, 0.06), vec3(0.38, 0.36, 0.42), hemi);
    vec3 dayKey   = vec3(1.0, 0.80, 0.52) * (ndl * 0.88 + 0.10);

    // Night: soft silver-blue moonlight
    vec3 nightAmb = mix(vec3(0.05, 0.09, 0.17), vec3(0.18, 0.26, 0.46), hemi);
    vec3 nightKey = vec3(0.62, 0.78, 1.0) * (ndl * 0.62 + 0.12);

    vec3 col = naturalCol * (mix(dayAmb, nightAmb, uNightMix) + mix(dayKey, nightKey, uNightMix)) * cupAO;

    // Warm golden rim & backlit petal translucency toward the low sun
    float backDot = pow(clamp(dot(-viewDir, sunDir), 0.0001, 1.0), 3.2);
    vec3 transTint = mix(vec3(1.0, 0.76, 0.44), vec3(0.64, 0.80, 1.0), uNightMix);
    col += naturalCol * transTint * (backDot * (0.28 + 0.54 * vPetal) + fresnel * 0.18 * vPetal);

    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(safeColor(col, naturalCol * 0.35), 1.0);
  }
`;

function SpeciesMesh({ data, material, onSelect, onHoverChange }) {
  const meshRef = useRef();

  useEffect(() => {
    const m = meshRef.current;
    if (!m) return;
    m.instanceMatrix.array.set(data.matrices.subarray(0, data.count * 16));
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [data]);

  const handlePointerDown = (e) => {
    if (useGardenStore.getState().isWishOpen) return;
    e.stopPropagation();
    const id = e.instanceId;
    if (id !== undefined && data.items[id]) {
      window.__lastFlowerSelectAt = performance.now();
      onSelect(data.items[id]);
    }
  };

  const handlePointerMove = (e) => {
    if (e.pointerType === 'touch' || useGardenStore.getState().isWishOpen) return;
    e.stopPropagation();
    const id = e.instanceId;
    if (id !== undefined && data.items[id]) onHoverChange(data.items[id]);
  };

  const handlePointerOut = (e) => {
    if (e.pointerType === 'touch') return;
    onHoverChange(null);
  };

  return (
    <instancedMesh
      ref={meshRef}
      name={`species-${data.species.id}`}
      args={[data.geo, material, data.count]}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerOut={handlePointerOut}
      frustumCulled={false}
    />
  );
}

export function InstancedFlowers3D({ perSpecies = 900 }) {
  const setSelectedFlower = useGardenStore((s) => s.setSelectedFlower);
  const setHoveredFlower = useGardenStore((s) => s.setHoveredFlower);
  const markInteracted = useGardenStore((s) => s.markInteracted);

  const { material, speciesDatasets, anchors } = useMemo(() => {
    const rng = createRNG(2026);
    const mat = new THREE.ShaderMaterial({
      vertexShader: flowerVertexShader,
      fragmentShader: flowerFragmentShader,
      uniforms: {
        uTime: sharedWindUniforms.uTime,
        uWindStrength: sharedWindUniforms.uWindStrength,
        uNightMix: sharedWindUniforms.uNightMix,
        uSunDir: { value: SUN_DIRECTION.clone() },
        uFogColor: sharedWindUniforms.uFogColor,
        uFogDensity: sharedWindUniforms.uFogDensity,
      },
      vertexColors: true,
      side: THREE.DoubleSide,
    });

    const allAnchors = [];
    const datasets = [];
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();

    FLOWER_SPECIES.forEach((species) => {
      const targetCount = Math.max(80, Math.round(perSpecies * species.weight));
      const geo = buildSpeciesGeometry(species.id);

      const matrices = new Float32Array(targetCount * 16);
      const tints = new Float32Array(targetCount * 3);
      const items = [];

      let placed = 0;
      let attempts = 0;
      const maxAttempts = targetCount * 16;

      while (placed < targetCount && attempts < maxAttempts) {
        attempts++;

        // Dense overlapping drifts along the full 250m Flower Garden corridor
        const z = rng() * (GARDEN_END_Z + 12) - 4;
        if (z > GARDEN_END_Z - 12 && rng() < (z - (GARDEN_END_Z - 12)) / 24) continue;
        const centerX = getPathCenterX(z);
        const side = rng() < 0.5 ? -1 : 1;
        const distBand = 0.42 + Math.pow(rng(), 1.44) * 14.5;
        const x = centerX + side * distBand;

        if (z > GARDEN_END_Z - 14 && Math.abs(x - centerX) < 5.0) continue;
        const dPath = getDistanceToPath(x, z);
        if (dPath < 0.44) continue;
        // Keep tall sunflowers slightly back from the lens line so path stays open
        if (species.id === 'sunflower' && dPath < 1.9) continue;

        const drift = fbm2D(
          x * species.noiseScale + species.noiseOffset[0],
          z * species.noiseScale + species.noiseOffset[1],
          3
        );
        if (drift < 0.36 && rng() > 0.25) continue;

        const groundY = getTerrainHeight(x, z);
        const sRange = species.scale || [0.82, 1.16];
        const scale = (sRange[0] + rng() * (sRange[1] - sRange[0])) * (drift > 0.6 ? 1.06 : 0.96);

        dummy.position.set(x, groundY - 0.02, z);
        dummy.rotation.set(
          (rng() - 0.5) * 0.18,
          rng() * Math.PI * 2,
          (rng() - 0.5) * 0.18
        );
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        dummy.matrix.toArray(matrices, placed * 16);

        const palHex = species.palette[Math.floor(rng() * species.palette.length)];
        tmpColor.set(palHex).multiplyScalar(0.92 + rng() * 0.16);
        tmpColor.toArray(tints, placed * 3);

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

      geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tints.subarray(0, placed * 3), 3));

      datasets.push({
        species,
        geo,
        matrices,
        items,
        count: placed,
      });
    });

    return { material: mat, speciesDatasets: datasets, anchors: allAnchors };
  }, [perSpecies]);

  useEffect(() => {
    setFlowerAnchors(anchors, 'mesh');
    return () => setFlowerAnchors([], 'mesh');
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
          material={material}
          onSelect={handleSelect}
          onHoverChange={handleHover}
        />
      ))}
    </group>
  );
}
