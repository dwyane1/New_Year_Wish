import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { wishStage } from '../world/wishAnchor';

// Subtle procedural cedar wood-grain texture for the cliffside bench slats
function createWoodTexture() {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 128;
  const ctx = cv.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#7c5132');
  grad.addColorStop(0.5, '#96643f');
  grad.addColorStop(1, '#6f462b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 128);

  // Subtle horizontal wood grain fibers
  ctx.strokeStyle = 'rgba(58, 30, 14, 0.25)';
  for (let i = 0; i < 38; i++) {
    ctx.lineWidth = 1 + (i % 3) * 0.6;
    const y = (i / 38) * 128;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(170, y + Math.sin(i) * 5, 340, y - Math.cos(i) * 4, 512, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Artisan wooden & scrolled wrought-iron cliffside bench + twin warm cage lanterns
// + draped rose-cream blanket + girl sitting peacefully gazing over the canyon!
export function CliffBenchAndGirl() {
  const hairRef = useRef();
  const headRef = useRef();
  const lanternRightRef = useRef();
  const lanternLeftRef = useRef();
  const flashLightRef = useRef();

  const {
    woodMat,
    ironMat,
    brassMat,
    blanketMat,
    dressMat,
    sashMat,
    skinMat,
    hairMat,
    hairGeo,
    armScrollGeo,
    legScrollGeo,
  } = useMemo(() => {
    const woodTex = createWoodTexture();

    const hGeo = new THREE.SphereGeometry(0.118, 18, 16);
    hGeo.scale(1.04, 1.55, 0.86);
    const hp = hGeo.attributes.position;
    for (let i = 0; i < hp.count; i++) {
      const x = hp.getX(i);
      const y = hp.getY(i);
      const z = hp.getZ(i);
      if (y < 0) {
        const t = Math.min(1, -y / 0.18);
        hp.setX(i, x * (1 + t * 0.34));
        hp.setZ(i, z - t * 0.055);
      }
    }
    hGeo.computeVertexNormals();

    // Graceful curved wrought-iron side armrest curve
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.65, -0.22),
      new THREE.Vector3(0, 0.66, 0.08),
      new THREE.Vector3(0, 0.61, 0.23),
      new THREE.Vector3(0, 0.50, 0.21),
      new THREE.Vector3(0, 0.42, 0.18),
    ]);
    const aGeo = new THREE.TubeGeometry(armCurve, 20, 0.02, 8, false);

    // Swept rear leg curving elegantly into the angled backrest
    const legCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.0, -0.22),
      new THREE.Vector3(0, 0.24, -0.18),
      new THREE.Vector3(0, 0.45, -0.22),
      new THREE.Vector3(0, 0.72, -0.28),
      new THREE.Vector3(0, 0.99, -0.35),
    ]);
    const lGeo = new THREE.TubeGeometry(legCurve, 22, 0.022, 8, false);

    return {
      woodMat: new THREE.MeshStandardMaterial({
        map: woodTex,
        emissive: '#28170c',
        emissiveIntensity: 0.36,
        roughness: 0.68,
        metalness: 0.04,
      }),
      ironMat: new THREE.MeshStandardMaterial({
        color: '#252938',
        roughness: 0.4,
        metalness: 0.7,
      }),
      brassMat: new THREE.MeshStandardMaterial({
        color: '#d4a664',
        emissive: '#4d3214',
        emissiveIntensity: 0.25,
        roughness: 0.32,
        metalness: 0.8,
      }),
      blanketMat: new THREE.MeshStandardMaterial({
        color: '#d9b5c2',
        emissive: '#3b2434',
        emissiveIntensity: 0.28,
        roughness: 0.92,
      }),
      dressMat: new THREE.MeshStandardMaterial({
        color: '#f2ebf8',
        emissive: '#42305e',
        emissiveIntensity: 0.38,
        roughness: 0.7,
        side: THREE.DoubleSide,
      }),
      sashMat: new THREE.MeshStandardMaterial({
        color: '#dfa2bd',
        emissive: '#54243e',
        emissiveIntensity: 0.32,
        roughness: 0.62,
      }),
      skinMat: new THREE.MeshStandardMaterial({
        color: '#eac7b4',
        emissive: '#2c1914',
        emissiveIntensity: 0.2,
        roughness: 0.72,
      }),
      hairMat: new THREE.MeshStandardMaterial({
        color: '#1e141b',
        emissive: '#1e1628',
        emissiveIntensity: 0.3,
        roughness: 0.4,
        metalness: 0.22,
      }),
      hairGeo: hGeo,
      armScrollGeo: aGeo,
      legScrollGeo: lGeo,
    };
  }, []);

  useFrame((state) => {
    const t = state.clock.getElapsedTime();
    if (hairRef.current) {
      hairRef.current.rotation.z = Math.sin(t * 1.35) * 0.045;
      hairRef.current.rotation.x = 0.08 + Math.sin(t * 1.0) * 0.025;
    }
    if (headRef.current) {
      headRef.current.rotation.x = -0.3 + Math.sin(t * 0.48) * 0.04;
      headRef.current.rotation.y = Math.sin(t * 0.3) * 0.12;
    }
    const flicker = Math.sin(t * 5.2) * 0.32 + Math.sin(t * 9.7) * 0.14;
    if (lanternRightRef.current) lanternRightRef.current.intensity = 4.8 + flicker;
    if (lanternLeftRef.current) lanternLeftRef.current.intensity = 2.6 + flicker * 0.7;
    if (flashLightRef.current) {
      flashLightRef.current.color.copy(wishStage.flashColor);
      flashLightRef.current.intensity = 0.8 + wishStage.flashIntensity * 3.2;
    }
  });

  // Reusable vintage caged ground lantern
  const VintageLantern = ({ position, scale = 1, lightRef, intensity = 4.2 }) => (
    <group position={position} scale={scale}>
      <pointLight
        ref={lightRef}
        position={[0, 0.26, 0]}
        distance={8.5}
        decay={2}
        color="#ffbd6b"
        intensity={intensity}
      />
      <mesh position={[0, 0.03, 0]} material={ironMat}>
        <cylinderGeometry args={[0.115, 0.135, 0.06, 8]} />
      </mesh>
      {/* Glowing warm amber glass core */}
      <mesh position={[0, 0.18, 0]}>
        <cylinderGeometry args={[0.082, 0.078, 0.25, 8]} />
        <meshBasicMaterial color="#ffe5a3" />
      </mesh>
      {/* 4 delicate iron cage ribs */}
      {[0, Math.PI / 2, Math.PI, Math.PI * 1.5].map((a, idx) => (
        <mesh key={idx} position={[Math.cos(a) * 0.092, 0.18, Math.sin(a) * 0.092]} material={ironMat}>
          <boxGeometry args={[0.014, 0.27, 0.014]} />
        </mesh>
      ))}
      <mesh position={[0, 0.33, 0]} material={ironMat}>
        <coneGeometry args={[0.125, 0.09, 8]} />
      </mesh>
      {/* Tiny brass hanging ring */}
      <mesh position={[0, 0.405, 0]} material={brassMat}>
        <torusGeometry args={[0.03, 0.008, 6, 12]} />
      </mesh>
    </group>
  );

  return (
    <group position={[0, 0, 2.8]} name="cliff-bench-and-girl">
      {/* Dynamic firework shimmer lighting the bench & girl */}
      <pointLight ref={flashLightRef} position={[0, 2.5, 2.2]} distance={16} decay={1.8} color="#ffd4a3" intensity={0.85} />
      {/* Soft silver moonlight rim behind her hair & shoulders */}
      <pointLight position={[-1.2, 2.0, 1.4]} distance={7} decay={2} color="#b8d0ff" intensity={1.8} />

      {/* ================= ARTISAN WOODEN & WROUGHT-IRON BENCH ================= */}
      <group name="bench">
        {/* 4 wood-grained seat slats */}
        {[-0.17, -0.055, 0.06, 0.175].map((dz, i) => (
          <mesh key={`seat-${i}`} position={[0, 0.44, dz]} material={woodMat} castShadow receiveShadow>
            <boxGeometry args={[1.76, 0.038, 0.095]} />
          </mesh>
        ))}

        {/* 3 angled backrest slats with subtle brass carriage bolts */}
        {[0.64, 0.785, 0.93].map((by, i) => (
          <group key={`back-${i}`}>
            <mesh
              position={[0, by, -0.24 - i * 0.038]}
              rotation={[-0.22, 0, 0]}
              material={woodMat}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[1.76, 0.105, 0.034]} />
            </mesh>
            {[-0.76, 0.76].map((bx, j) => (
              <mesh key={j} position={[bx, by, -0.262 - i * 0.038]} rotation={[Math.PI / 2 - 0.22, 0, 0]} material={brassMat}>
                <cylinderGeometry args={[0.014, 0.014, 0.012, 8]} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Left & Right scrolled wrought-iron leg & armrest frames */}
        {[-0.76, 0.76].map((lx, idx) => (
          <group key={`frame-${idx}`} position={[lx, 0, 0]}>
            <mesh position={[0, 0.22, 0.18]} material={ironMat} castShadow>
              <boxGeometry args={[0.044, 0.44, 0.044]} />
            </mesh>
            <mesh geometry={legScrollGeo} material={ironMat} castShadow />
            <mesh geometry={armScrollGeo} material={ironMat} castShadow />
            <mesh position={[0, 0.415, -0.02]} material={ironMat}>
              <boxGeometry args={[0.044, 0.04, 0.46]} />
            </mesh>
          </group>
        ))}

        {/* Subtle iron cross brace */}
        <mesh position={[0, 0.2, -0.18]} material={ironMat}>
          <boxGeometry args={[1.52, 0.028, 0.028]} />
        </mesh>

        {/* Soft cozy folded blanket draped gently on the right side of the bench */}
        <group position={[0.48, 0.47, 0.04]} rotation={[0, -0.18, 0]}>
          <mesh scale={[1.15, 0.34, 0.95]} material={blanketMat}>
            <sphereGeometry args={[0.19, 14, 10]} />
          </mesh>
          <mesh position={[0.05, -0.06, 0.16]} rotation={[0.55, 0, 0]} scale={[1.1, 0.35, 0.55]} material={blanketMat}>
            <boxGeometry args={[0.28, 0.18, 0.26]} />
          </mesh>
        </group>
      </group>

      {/* Twin warm vintage ground lanterns framing both sides of the cliffside bench */}
      <VintageLantern position={[-1.14, 0, 0.08]} scale={1.08} lightRef={lanternRightRef} intensity={4.8} />
      <VintageLantern position={[1.16, -0.02, 0.28]} scale={0.82} lightRef={lanternLeftRef} intensity={2.6} />

      {/* ================= GIRL SITTING PEACEFULLY ON THE BENCH ================= */}
      <group position={[-0.18, 0.46, -0.02]} name="seated-girl">
        <mesh position={[0, -0.08, 0.19]} rotation={[0.48, 0, 0]} material={dressMat} castShadow>
          <cylinderGeometry args={[0.15, 0.29, 0.56, 22]} />
        </mesh>
        <mesh position={[0, 0.02, -0.02]} scale={[1.24, 0.65, 1.08]} material={dressMat} castShadow>
          <sphereGeometry args={[0.19, 16, 12]} />
        </mesh>

        {/* Waist ribbon */}
        <mesh position={[0, 0.16, -0.05]} rotation={[0.06, 0, 0]} scale={[1.08, 1, 0.78]} material={sashMat}>
          <torusGeometry args={[0.105, 0.022, 10, 22]} />
        </mesh>

        {/* Torso gently leaning back */}
        <group rotation={[-0.12, 0, 0]}>
          <mesh position={[0, 0.33, -0.04]} scale={[1.08, 1.0, 0.74]} material={dressMat} castShadow>
            <cylinderGeometry args={[0.132, 0.106, 0.34, 18]} />
          </mesh>

          <mesh position={[0, 0.49, -0.04]} scale={[1.38, 0.44, 0.85]} material={dressMat}>
            <sphereGeometry args={[0.132, 16, 12]} />
          </mesh>

          {/* Relaxed arms resting gently toward her lap */}
          <mesh position={[0.145, 0.34, 0.02]} rotation={[-0.36, 0, 0.08]} material={dressMat}>
            <capsuleGeometry args={[0.032, 0.16, 5, 10]} />
          </mesh>
          <mesh position={[-0.145, 0.34, 0.02]} rotation={[-0.36, 0, -0.08]} material={dressMat}>
            <capsuleGeometry args={[0.032, 0.16, 5, 10]} />
          </mesh>
          <mesh position={[0.15, 0.2, 0.12]} rotation={[-0.95, 0, -0.22]} material={skinMat}>
            <capsuleGeometry args={[0.022, 0.18, 4, 8]} />
          </mesh>
          <mesh position={[-0.15, 0.2, 0.12]} rotation={[-0.95, 0, 0.22]} material={skinMat}>
            <capsuleGeometry args={[0.022, 0.18, 4, 8]} />
          </mesh>

          {/* Neck & head gazing up toward the moon, fireworks & sky wish */}
          <group ref={headRef} position={[0, 0.56, -0.03]}>
            <mesh position={[0, 0.04, 0]} material={skinMat}>
              <cylinderGeometry args={[0.036, 0.042, 0.1, 10]} />
            </mesh>
            <mesh position={[0, 0.15, 0.01]} scale={[0.92, 1.06, 0.96]} material={skinMat}>
              <sphereGeometry args={[0.095, 16, 14]} />
            </mesh>
            <mesh position={[0, 0.17, -0.015]} scale={[1.04, 1.06, 1.05]} material={hairMat}>
              <sphereGeometry args={[0.1, 16, 14]} />
            </mesh>

            {/* Layered dark flowing hair swaying softly down her back */}
            <group ref={hairRef} position={[0, 0.12, -0.068]}>
              <mesh position={[0, -0.15, -0.02]} geometry={hairGeo} material={hairMat} />
              <mesh position={[-0.062, -0.17, -0.01]} rotation={[0.05, 0, 0.14]} scale={[0.55, 0.92, 0.62]} geometry={hairGeo} material={hairMat} />
              <mesh position={[0.062, -0.17, -0.01]} rotation={[0.05, 0, -0.14]} scale={[0.55, 0.92, 0.62]} geometry={hairGeo} material={hairMat} />
            </group>

            {/* Delicate pearl-pink hair bow */}
            <mesh position={[0, 0.13, -0.115]} material={sashMat}>
              <sphereGeometry args={[0.022, 8, 6]} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}
