import React, { useMemo, useRef, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SUN_DIRECTION, getTerrainHeight, GARDEN_END_Z } from './PathCurve';
import { createRNG } from './mathUtils';
import { getWindJS, safeColorGLSL, sharedWindUniforms } from '../shaders/windGLSL';

const pollenVertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  varying float vAlpha;
  varying float vSunGlow;
  uniform vec3 uSunDir;

  void main() {
    vec3 p = position;
    // Gentle floating curl around camera
    p.x += sin(uTime * 0.42 + aPhase * 6.2831) * 0.55;
    p.y += sin(uTime * 0.65 + aPhase * 12.1) * 0.25 + mod(uTime * 0.08 + aPhase * 3.0, 2.2) - 1.1;
    p.z += cos(uTime * 0.38 + aPhase * 4.7) * 0.45;

    // Wrap gently inside a local bubble moving with the camera
    vec3 rel = p - cameraPosition;
    rel.x = mod(rel.x + 18.0, 36.0) - 18.0;
    rel.y = mod(rel.y + 3.2, 5.2) - 1.8;
    rel.z = mod(rel.z + 10.0, 44.0) - 10.0;
    vec3 worldPos = cameraPosition + rel;

    vec4 mvPos = viewMatrix * vec4(worldPos, 1.0);
    float dist = max(-mvPos.z, 0.25);

    vec3 viewDir = normalize(worldPos - cameraPosition);
    vSunGlow = pow(clamp(dot(viewDir, normalize(uSunDir)), 0.0001, 1.0), 2.5);

    float twinkle = 0.55 + 0.45 * sin(uTime * 2.1 + aPhase * 23.0);
    vAlpha = smoothstep(42.0, 10.0, dist) * smoothstep(0.35, 1.4, dist) * twinkle;

    gl_PointSize = clamp(aSize * (145.0 / dist), 1.4, 11.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const pollenFragmentShader = /* glsl */ `
  uniform float uNightMix;
  varying float vAlpha;
  varying float vSunGlow;
  ${safeColorGLSL}

  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float r = length(c);
    if (r > 0.5) discard;
    float soft = smoothstep(0.5, 0.04, r);
    // Day: soft golden pollen bokeh | Night: luminous warm champagne-gold fireflies
    vec3 dayCol = mix(vec3(1.0, 0.89, 0.62), vec3(1.0, 0.96, 0.82), vSunGlow);
    vec3 nightCol = mix(vec3(0.95, 0.92, 0.58), vec3(0.76, 0.96, 0.72), vSunGlow * 0.6);
    vec3 col = mix(dayCol, nightCol, uNightMix);
    col = safeColor(col, vec3(1.0, 0.9, 0.7));
    float alpha = soft * soft * vAlpha * mix(0.48 + vSunGlow * 0.45, 0.68 + vSunGlow * 0.25, uNightMix);
    gl_FragColor = vec4(col, alpha);
  }
`;

const shaftVertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const shaftFragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform float uNightMix;
  varying vec2 vUv;
  ${safeColorGLSL}

  void main() {
    float edgeX = sin(vUv.x * 3.14159);
    float edgeY = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
    float shimmer = 0.75 + 0.25 * sin(uTime * 0.35 + vUv.x * 5.0);
    vec3 dayCol = pow(vec3(1.0, 0.82, 0.52), vec3(2.2));
    vec3 nightCol = pow(vec3(0.62, 0.78, 1.0), vec3(2.2));
    vec3 col = mix(dayCol, nightCol, uNightMix);
    float a = pow(max(edgeX, 0.0001), 2.2) * edgeY * shimmer * uOpacity * mix(1.0, 0.62, uNightMix);
    gl_FragColor = vec4(safeColor(col, dayCol), a);
  }
`;

const PETAL_COLORS = [
  '#f8b4a0',
  '#f6d2c8',
  '#fce8a6',
  '#f2a6c2',
  '#faf4e8',
  '#d2b2ef',
  '#f5967e',
];

export function AtmosphereParticles({ pollenCount = 650, petalCount = 95, lightShafts = true }) {
  const petalsRef = useRef();
  const shaftsGroupRef = useRef();
  const dummyRef = useRef(new THREE.Object3D());

  // 1) Floating golden pollen motes (camera-relative bubble so they are always around you)
  const { pollenGeo, pollenMat } = useMemo(() => {
    const rng = createRNG(5150);
    const pos = new Float32Array(pollenCount * 3);
    const sizes = new Float32Array(pollenCount);
    const phases = new Float32Array(pollenCount);

    for (let i = 0; i < pollenCount; i++) {
      pos[i * 3] = (rng() - 0.5) * 36;
      pos[i * 3 + 1] = rng() * 4.2 + 0.15;
      pos[i * 3 + 2] = rng() * 44 - 6;
      sizes[i] = 0.24 + rng() * 0.42;
      phases[i] = rng();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: pollenVertexShader,
      fragmentShader: pollenFragmentShader,
      uniforms: {
        uTime: sharedWindUniforms.uTime,
        uNightMix: sharedWindUniforms.uNightMix,
        uSunDir: { value: SUN_DIRECTION.clone() },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    return { pollenGeo: geo, pollenMat: mat };
  }, [pollenCount]);

  // 2) Curved drifting flower petals riding the shared wind
  const { petalGeo, petalMat, petalAgents, petalColors } = useMemo(() => {
    const rng = createRNG(9099);

    // Smooth rounded cupped petal shape (no boxy hexagon silhouette!)
    const geo = new THREE.PlaneGeometry(0.046, 0.068, 4, 5);
    const gp = geo.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i);
      const y = gp.getY(i);
      const v = (y + 0.034) / 0.068; // 0..1
      const roundProfile = Math.sin(Math.max(0, Math.min(1, v)) * Math.PI);
      gp.setX(i, x * Math.pow(roundProfile, 0.68));
      gp.setZ(i, -(x * x * 18 + y * y * 6.5));
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      roughness: 0.55,
      metalness: 0.0,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      emissive: new THREE.Color('#4a2c16'),
      emissiveIntensity: 0.25,
    });

    const agents = [];
    const colArr = new Float32Array(petalCount * 3);
    const tmpCol = new THREE.Color();

    for (let i = 0; i < petalCount; i++) {
      agents.push({
        ox: (rng() - 0.5) * 26,
        y: 0.35 + rng() * 3.1,
        oz: rng() * 30 - 3,
        rotX: rng() * Math.PI * 2,
        rotY: rng() * Math.PI * 2,
        rotZ: rng() * Math.PI * 2,
        spinX: (rng() - 0.5) * 2.1,
        spinY: (rng() - 0.5) * 1.9,
        spinZ: (rng() - 0.5) * 1.5,
        fallSpeed: 0.14 + rng() * 0.18,
        scale: 0.75 + rng() * 0.65,
        phase: rng() * 6.28,
      });

      tmpCol.set(PETAL_COLORS[Math.floor(rng() * PETAL_COLORS.length)]);
      tmpCol.toArray(colArr, i * 3);
    }

    return { petalGeo: geo, petalMat: mat, petalAgents: agents, petalColors: colArr };
  }, [petalCount]);

  useEffect(() => {
    const mesh = petalsRef.current;
    if (!mesh) return;
    const c = new THREE.Color();
    for (let i = 0; i < petalCount; i++) {
      c.fromArray(petalColors, i * 3);
      mesh.setColorAt(i, c);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [petalColors, petalCount]);

  // 3) Subtle golden volumetric sun shafts drifting in front of the viewer
  const shaftsData = useMemo(() => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: shaftVertexShader,
      fragmentShader: shaftFragmentShader,
      uniforms: {
        uTime: sharedWindUniforms.uTime,
        uNightMix: sharedWindUniforms.uNightMix,
        uOpacity: { value: 0.048 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    return {
      mat,
      items: [
        { pos: [14, 10, 48], rot: [0, -0.25, 0.56], scale: [14, 34, 1] },
        { pos: [6, 11, 66], rot: [0, -0.15, 0.52], scale: [16, 38, 1] },
        { pos: [20, 10, 82], rot: [0, -0.3, 0.6], scale: [18, 40, 1] },
      ],
    };
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const time = state.clock.getElapsedTime();
    const cam = state.camera.position;

    // Fade golden-hour petals & sun shafts out smoothly once we enter the Sunset Valley / Moonlit Cliff
    const inGarden = Math.max(0, Math.min(1, 1 - (cam.z - (GARDEN_END_Z - 14)) / 34));

    if (petalsRef.current) {
      petalsRef.current.visible = inGarden > 0.02;
    }
    if (shaftsGroupRef.current) {
      shaftsGroupRef.current.visible = inGarden > 0.02;
      shaftsData.mat.uniforms.uOpacity.value = 0.048 * inGarden;
    }

    if (petalsRef.current && petalsRef.current.visible) {
      const dummy = dummyRef.current;
      for (let i = 0; i < petalAgents.length; i++) {
        const a = petalAgents[i];
        const worldX = cam.x + a.ox;
        const worldZ = cam.z + a.oz;
        const wind = getWindJS(worldX, worldZ, time, 1.0);

        a.ox += wind.x * 1.4 * dt + 0.18 * dt;
        a.oz += wind.z * 1.2 * dt;
        a.y -= (a.fallSpeed - Math.sin(time * 2.0 + a.phase) * 0.08) * dt;

        // Keep drifting petals circulating softly around the camera
        if (a.ox > 14) a.ox -= 28;
        if (a.ox < -14) a.ox += 28;
        if (a.oz > 27) a.oz -= 30;
        if (a.oz < -3) a.oz += 30;

        const floorY = getTerrainHeight(cam.x + a.ox, cam.z + a.oz) + 0.12;
        if (a.y < floorY) {
          a.y = floorY + 2.8 + (a.phase % 0.8);
        }

        // Keep drifting petals away from the immediate lens plane so none photobomb huge in front of camera
        const nearCamDistSq = a.ox * a.ox + (a.y - cam.y) * (a.y - cam.y) + a.oz * a.oz;
        const lensFade = nearCamDistSq < 2.25 ? 0.0 : Math.min(1, (nearCamDistSq - 2.25) / 3.0);

        dummy.position.set(cam.x + a.ox, a.y, cam.z + a.oz);
        dummy.rotation.set(
          a.rotX + time * a.spinX,
          a.rotY + time * a.spinY,
          a.rotZ + time * a.spinZ
        );
        dummy.scale.setScalar(a.scale * 0.68 * lensFade);
        dummy.updateMatrix();
        petalsRef.current.setMatrixAt(i, dummy.matrix);
      }
      petalsRef.current.instanceMatrix.needsUpdate = true;
    }

    if (shaftsGroupRef.current) {
      shaftsGroupRef.current.position.set(cam.x, 0, cam.z);
    }
  });

  return (
    <group name="atmosphere">
      <points geometry={pollenGeo} material={pollenMat} frustumCulled={false} />
      <instancedMesh
        ref={petalsRef}
        args={[petalGeo, petalMat, petalCount]}
        frustumCulled={false}
      />
      {lightShafts && (
        <group ref={shaftsGroupRef}>
          {shaftsData.items.map((item, idx) => (
            <mesh
              key={idx}
              position={item.pos}
              rotation={item.rot}
              scale={item.scale}
              material={shaftsData.mat}
              renderOrder={2}
            >
              <planeGeometry args={[1, 1]} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}
