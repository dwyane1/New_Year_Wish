import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { wishStage } from '../world/wishAnchor';
import { useGardenStore } from '../state/useGardenStore';
import { getTerrainHeight } from '../world/PathCurve';

export function WishGirl() {
  const isWishOpen = useGardenStore((s) => s.isWishOpen);
  const groupRef = useRef();
  const hairRef = useRef();
  const headRef = useRef();
  const skirtRef = useRef();
  const leftArmRef = useRef();
  const rightArmRef = useRef();
  const flashLightRef = useRef();
  const opacityRef = useRef(0);

  // Build sculpted dress skirt, bodice, and flowing hair strand geometries once
  const { skirtGeo, bodiceGeo, hairGeo, materials } = useMemo(() => {
    // Graceful fluted midi-length A-line skirt (LatheGeometry with gentle flared hem)
    const skirtPts = [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.36, 0.02),
      new THREE.Vector2(0.33, 0.16),
      new THREE.Vector2(0.26, 0.38),
      new THREE.Vector2(0.19, 0.62),
      new THREE.Vector2(0.125, 0.88),
      new THREE.Vector2(0.105, 0.96),
    ];
    const sGeo = new THREE.LatheGeometry(skirtPts, 28);
    // Add subtle vertical pleats around the hem so moonlight & firework light catch folds
    const sp = sGeo.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i);
      const y = sp.getY(i);
      const z = sp.getZ(i);
      const ang = Math.atan2(z, x);
      const pleat = Math.sin(ang * 10) * 0.018 * (1 - y / 0.98);
      const r = Math.hypot(x, z);
      if (r > 0.03) {
        const scale = (r + pleat) / r;
        sp.setX(i, x * scale);
        sp.setZ(i, z * scale);
      }
    }
    sGeo.computeVertexNormals();

    // Soft fitted upper bodice
    const bodicePts = [
      new THREE.Vector2(0.102, 0.0),
      new THREE.Vector2(0.12, 0.12),
      new THREE.Vector2(0.145, 0.28),
      new THREE.Vector2(0.115, 0.36),
      new THREE.Vector2(0.055, 0.39),
    ];
    const bGeo = new THREE.LatheGeometry(bodicePts, 22);
    bGeo.scale(1.08, 1.0, 0.72);
    bGeo.computeVertexNormals();

    // Layered flowing long hair shape draped gently over the back & shoulders
    const hGeo = new THREE.SphereGeometry(0.118, 18, 16);
    hGeo.scale(1.04, 1.55, 0.86);
    const hp = hGeo.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      const x = hp.getX(i);
      const y = hp.getY(i);
      const z = hp.getZ(i);
      if (y < 0) {
        const t = Math.min(1, -y / 0.18);
        hp.setX(i, x * (1 + t * 0.32));
        hp.setZ(i, z - t * 0.055);
      }
    }
    hGeo.computeVertexNormals();

    const dressMat = new THREE.MeshStandardMaterial({
      color: '#f2e8f6', // soft moonlight pearl-blush ivory
      emissive: '#3e2d5a',
      emissiveIntensity: 0.32,
      roughness: 0.72,
      metalness: 0.06,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });

    const sashMat = new THREE.MeshStandardMaterial({
      color: '#d99db8',
      emissive: '#4d2238',
      emissiveIntensity: 0.28,
      roughness: 0.65,
      transparent: true,
      opacity: 0,
    });

    const skinMat = new THREE.MeshStandardMaterial({
      color: '#e8c4b0',
      emissive: '#2c1914',
      emissiveIntensity: 0.18,
      roughness: 0.72,
      transparent: true,
      opacity: 0,
    });

    const hairMat = new THREE.MeshStandardMaterial({
      color: '#22171d',
      emissive: '#1e1628',
      emissiveIntensity: 0.28,
      roughness: 0.42,
      metalness: 0.2,
      transparent: true,
      opacity: 0,
    });

    return {
      skirtGeo: sGeo,
      bodiceGeo: bGeo,
      hairGeo: hGeo,
      materials: { dressMat, sashMat, skinMat, hairMat },
    };
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();

    const targetOp = isWishOpen && wishStage.ready ? 1 : 0;
    opacityRef.current = THREE.MathUtils.lerp(opacityRef.current, targetOp, dt * 2.4);
    const op = opacityRef.current;

    if (!groupRef.current) return;
    groupRef.current.visible = op > 0.01;
    if (!groupRef.current.visible) return;

    materials.dressMat.opacity = op;
    materials.sashMat.opacity = op;
    materials.skinMat.opacity = op;
    materials.hairMat.opacity = op;

    // Anchor firmly to the path ground facing forward toward the fireworks & moonlit sky
    const gPos = wishStage.girlPos;
    const groundY = getTerrainHeight(gPos.x, gPos.z);
    groupRef.current.position.set(gPos.x, groundY - 0.02, gPos.z);
    const yaw = Math.atan2(wishStage.forward.x, wishStage.forward.z);
    groupRef.current.rotation.y = yaw;

    // Gentle living breeze & breathing motion
    if (skirtRef.current) {
      skirtRef.current.rotation.z = Math.sin(t * 1.1) * 0.028;
      skirtRef.current.rotation.x = Math.sin(t * 0.85) * 0.022 + 0.02;
    }
    if (hairRef.current) {
      hairRef.current.rotation.z = Math.sin(t * 1.45 + 0.8) * 0.045;
      hairRef.current.rotation.x = 0.08 + Math.sin(t * 1.1) * 0.03;
    }
    if (headRef.current) {
      // Looking gently upward in wonder toward the fireworks and "Happy New Year 2027"
      headRef.current.rotation.x = -0.34 + Math.sin(t * 0.55) * 0.045;
      headRef.current.rotation.y = Math.sin(t * 0.35) * 0.14;
    }
    if (leftArmRef.current && rightArmRef.current) {
      // Soft relaxed posture with arms gently close by her dress
      leftArmRef.current.rotation.z = 0.06 + Math.sin(t * 0.9) * 0.025;
      rightArmRef.current.rotation.z = -0.06 - Math.sin(t * 0.9 + 0.5) * 0.025;
    }

    // Dynamic firework shimmer light illuminating her silhouette, dress, hair & nearby petals
    if (flashLightRef.current) {
      flashLightRef.current.color.copy(wishStage.flashColor);
      flashLightRef.current.intensity = (0.65 + wishStage.flashIntensity * 3.8) * op;
    }
  });

  return (
    <group ref={groupRef} visible={false} name="wish-girl">
      {/* Subtle rim & firework reflection light floating gently ahead-above her */}
      <pointLight
        ref={flashLightRef}
        position={[0, 2.2, 2.2]}
        distance={14}
        decay={1.8}
        color="#ffd4a3"
        intensity={0.8}
      />

      {/* Flowing dress skirt */}
      <mesh ref={skirtRef} geometry={skirtGeo} material={materials.dressMat} castShadow />

      {/* Delicate waist ribbon */}
      <mesh position={[0, 0.95, 0]} scale={[1.06, 1, 0.76]} material={materials.sashMat}>
        <torusGeometry args={[0.106, 0.022, 10, 24]} />
      </mesh>

      {/* Upper torso / bodice */}
      <mesh position={[0, 0.94, 0]} geometry={bodiceGeo} material={materials.dressMat} castShadow />

      {/* Soft draped shawl / puff sleeves blending gracefully into her bodice */}
      <mesh position={[0, 1.24, 0]} scale={[1.38, 0.45, 0.85]} material={materials.dressMat}>
        <sphereGeometry args={[0.135, 16, 12]} />
      </mesh>

      {/* Relaxed graceful arms nestled softly at her sides */}
      <group ref={leftArmRef} position={[0.145, 1.22, 0.01]}>
        <mesh position={[0.01, -0.14, 0.01]} rotation={[0.08, 0, 0.05]} material={materials.dressMat}>
          <capsuleGeometry args={[0.036, 0.16, 5, 10]} />
        </mesh>
        <mesh position={[0.02, -0.32, 0.04]} rotation={[0.24, 0, 0.04]} material={materials.skinMat}>
          <capsuleGeometry args={[0.024, 0.18, 5, 8]} />
        </mesh>
      </group>

      <group ref={rightArmRef} position={[-0.145, 1.22, 0.01]}>
        <mesh position={[-0.01, -0.14, 0.01]} rotation={[0.08, 0, -0.05]} material={materials.dressMat}>
          <capsuleGeometry args={[0.036, 0.16, 5, 10]} />
        </mesh>
        <mesh position={[-0.02, -0.32, 0.04]} rotation={[0.24, 0, -0.04]} material={materials.skinMat}>
          <capsuleGeometry args={[0.024, 0.18, 5, 8]} />
        </mesh>
      </group>

      {/* Neck & tilted head watching the sky */}
      <group ref={headRef} position={[0, 1.33, 0]}>
        <mesh position={[0, 0.04, 0]} material={materials.skinMat}>
          <cylinderGeometry args={[0.038, 0.044, 0.1, 10]} />
        </mesh>
        <mesh position={[0, 0.155, 0.01]} scale={[0.92, 1.06, 0.96]} material={materials.skinMat}>
          <sphereGeometry args={[0.098, 16, 14]} />
        </mesh>

        {/* Crown hair cap */}
        <mesh position={[0, 0.175, -0.015]} scale={[1.04, 1.06, 1.05]} material={materials.hairMat}>
          <sphereGeometry args={[0.102, 16, 14]} />
        </mesh>

        {/* Flowing layered hair cascading down her back & swaying gently */}
        <group ref={hairRef} position={[0, 0.12, -0.068]}>
          <mesh position={[0, -0.16, -0.02]} geometry={hairGeo} material={materials.hairMat} />
          <mesh position={[-0.065, -0.18, -0.01]} rotation={[0.05, 0, 0.14]} scale={[0.55, 0.95, 0.65]} geometry={hairGeo} material={materials.hairMat} />
          <mesh position={[0.065, -0.18, -0.01]} rotation={[0.05, 0, -0.14]} scale={[0.55, 0.95, 0.65]} geometry={hairGeo} material={materials.hairMat} />
        </group>

        {/* Delicate pearl hair ribbon/bow catching moonlight */}
        <mesh position={[0, 0.135, -0.115]} material={materials.sashMat}>
          <sphereGeometry args={[0.024, 8, 6]} />
        </mesh>
      </group>
    </group>
  );
}
