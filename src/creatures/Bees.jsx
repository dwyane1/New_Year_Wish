import React, { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createRNG } from '../world/mathUtils';
import { getWindJS } from '../shaders/windGLSL';
import { getFlowerAnchors } from '../flowers/flowerRegistry';
import { GARDEN_END_Z } from '../world/PathCurve';

// Honeybees hovering smoothly from flower to flower near the viewer with fast-blurring wings
// (inspired by her-garden/src/creatures/Bees.jsx).
function Bee({ seed, shared }) {
  const root = useRef();
  const wl = useRef();
  const wr = useRef();
  const { camera } = useThree();
  const st = useMemo(
    () => ({
      R: createRNG(seed * 7 + 3),
      pos: new THREE.Vector3(0, -50, 0),
      flower: null,
      timer: 0,
      vel: new THREE.Vector3(),
    }),
    [seed]
  );
  const tmp = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, dtRaw) => {
    if (!root.current) return;
    // Retire gently once past the Flower Garden
    if (camera.position.z > GARDEN_END_Z + 18) {
      root.current.visible = false;
      return;
    }
    root.current.visible = true;

    const dt = Math.min(dtRaw, 0.05);
    const t = state.clock.getElapsedTime();
    const heads = getFlowerAnchors();
    if (!heads.length) return;

    st.timer -= dt;
    if (
      !st.flower ||
      st.timer < 0 ||
      Math.hypot(st.flower.x - camera.position.x, st.flower.z - camera.position.z) > 16
    ) {
      let best = null;
      for (let i = 0; i < 80; i++) {
        const h = heads[Math.floor(st.R() * heads.length)];
        const d = Math.hypot(h.x - camera.position.x, h.z - (camera.position.z + 5));
        if (d < 9.5) {
          best = h;
          break;
        }
      }
      if (best) {
        if (st.pos.y < -10) st.pos.set(best.x, best.y + 0.8, best.z);
        st.flower = best;
      }
      st.timer = 1.4 + st.R() * 3.2;
    }
    if (!st.flower) return;

    const wind = getWindJS(st.flower.baseX ?? st.flower.x, st.flower.baseZ ?? st.flower.z, t, 1.0);
    tmp.set(
      st.flower.x + wind.x + Math.sin(t * 3.0 + seed) * 0.08,
      st.flower.y + 0.12 + Math.sin(t * 5.0 + seed) * 0.05,
      st.flower.z + wind.z + Math.cos(t * 2.6 + seed) * 0.08
    );
    tmp.sub(st.pos).multiplyScalar(2.35);
    st.vel.lerp(tmp, 1 - Math.exp(-dt * 4.2));
    st.pos.addScaledVector(st.vel, dt);

    root.current.position.copy(st.pos);
    root.current.position.x += Math.sin(t * 23 + seed) * 0.006;
    if (st.vel.lengthSq() > 1e-4) {
      root.current.rotation.y = Math.atan2(st.vel.x, st.vel.z);
    }
    const flap = Math.sin(t * 140 + seed) * 0.62;
    wl.current.rotation.z = 0.4 + flap;
    wr.current.rotation.z = -0.4 - flap;
  });

  return (
    <group ref={root} scale={1.08} visible={false}>
      <mesh scale={[0.045, 0.042, 0.07]} geometry={shared.bodyGeo} material={shared.yellowMat} />
      {[-0.02, 0.025].map((z) => (
        <mesh key={z} position={[0, 0, z]} scale={[0.047, 0.044, 0.012]} geometry={shared.bodyGeo} material={shared.darkMat} />
      ))}
      <mesh position={[0, 0.005, 0.075]} scale={0.03} geometry={shared.headGeo} material={shared.darkMat} />
      {[
        [wl, 1],
        [wr, -1],
      ].map(([r, s]) => (
        <group key={s} ref={r} position={[0, 0.035, 0.01]}>
          <mesh position={[s * 0.045, 0, 0]} scale={[0.052, 0.004, 0.026]} geometry={shared.wingGeo} material={shared.wingMat} />
        </group>
      ))}
    </group>
  );
}

export function Bees({ count = 16 }) {
  const shared = useMemo(
    () => ({
      bodyGeo: new THREE.SphereGeometry(1, 10, 8),
      headGeo: new THREE.SphereGeometry(1, 8, 6),
      wingGeo: new THREE.SphereGeometry(1, 8, 6),
      yellowMat: new THREE.MeshStandardMaterial({ color: '#f2b21c', roughness: 0.65 }),
      darkMat: new THREE.MeshStandardMaterial({ color: '#1c140c', roughness: 0.8 }),
      wingMat: new THREE.MeshStandardMaterial({
        color: '#e8f2ff',
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      }),
    }),
    []
  );

  return (
    <group name="meadow-bees">
      {Array.from({ length: count }, (_, i) => (
        <Bee key={i} seed={i + 1} shared={shared} />
      ))}
    </group>
  );
}
