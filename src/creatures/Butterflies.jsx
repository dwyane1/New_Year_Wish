import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getTerrainHeight, walkPath, GARDEN_END_Z } from '../world/PathCurve';
import { createRNG } from '../world/mathUtils';
import { getWindJS } from '../shaders/windGLSL';
import { getFlowerAnchors } from '../flowers/flowerRegistry';

const BUTTERFLY_PALETTES = [
  { name: 'yellow', main: '#ffd447', accent: '#fff4a8', edge: '#332510', spots: '#ffe680' },
  { name: 'orange', main: '#f47b3b', accent: '#ffb563', edge: '#2a160c', spots: '#fff1d6' },
  { name: 'blue', main: '#3d9df5', accent: '#7cd2ff', edge: '#142640', spots: '#e3f4ff' },
  { name: 'pink', main: '#f47fb0', accent: '#ffbdd9', edge: '#3a1b2b', spots: '#fff0f6' },
  { name: 'white', main: '#faf7f0', accent: '#fffef9', edge: '#5a5347', spots: '#f6d591' },
  { name: 'violet', main: '#9b6ef3', accent: '#c9a9ff', edge: '#261840', spots: '#f2e8ff' },
];

// Paint delicate ornate right-wing texture (left wing mirrors via geometry UVs)
function createWingTexture(pal) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  // Forewing + hindwing graceful silhouette anchored near x=8 (thorax hinge)
  ctx.save();
  ctx.beginPath();
  // Forewing
  ctx.moveTo(8, 56);
  ctx.bezierCurveTo(22, 16, 86, 4, 118, 22);
  ctx.bezierCurveTo(126, 36, 108, 66, 62, 68);
  // Hindwing
  ctx.bezierCurveTo(106, 72, 112, 102, 74, 118);
  ctx.bezierCurveTo(42, 128, 16, 106, 8, 72);
  ctx.closePath();

  const grad = ctx.createRadialGradient(34, 58, 6, 68, 60, 88);
  grad.addColorStop(0, pal.accent);
  grad.addColorStop(0.62, pal.main);
  grad.addColorStop(1, pal.edge);
  ctx.fillStyle = grad;
  ctx.fill();

  // Clip veins & spots inside wing silhouette
  ctx.clip();

  // Delicate dark veins
  ctx.strokeStyle = pal.edge;
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = 2.2;
  [
    [10, 56, 114, 24],
    [12, 58, 108, 44],
    [12, 62, 92, 64],
    [10, 68, 92, 92],
    [10, 70, 66, 114],
  ].forEach(([x1, y1, x2, y2]) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) * 0.5, (y1 + y2) * 0.5 - 6, x2, y2);
    ctx.stroke();
  });

  // Soft luminous margin spots
  ctx.fillStyle = pal.spots;
  ctx.globalAlpha = 0.85;
  [
    [106, 28, 5],
    [98, 42, 4],
    [88, 56, 3.5],
    [88, 86, 4],
    [74, 102, 4.5],
    [54, 112, 3.5],
  ].forEach(([x, y, r]) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createButterflyRig(material, bodyMat, scale) {
  const group = new THREE.Group();

  // Wing plane anchored at x=0 (thorax hinge) extending outward
  const wingGeo = new THREE.PlaneGeometry(0.088, 0.095);
  wingGeo.rotateX(-Math.PI / 2);
  wingGeo.translate(0.044, 0, 0);

  const rightWing = new THREE.Mesh(wingGeo, material);
  const leftWing = new THREE.Mesh(wingGeo, material);
  leftWing.scale.x = -1;

  // Slim dark thorax & abdomen body
  const bodyGeo = new THREE.CapsuleGeometry(0.0045, 0.044, 3, 6);
  bodyGeo.rotateX(Math.PI / 2);
  const body = new THREE.Mesh(bodyGeo, bodyMat);

  group.add(body);
  group.add(rightWing);
  group.add(leftWing);
  group.scale.setScalar(scale);

  return { group, leftWing, rightWing };
}

export function Butterflies({ count = 24 }) {
  const containerRef = useRef();

  const { agents, materials, bodyMat } = useMemo(() => {
    const rng = createRNG(4444);

    const mats = BUTTERFLY_PALETTES.map((pal) => {
      const tex = createWingTexture(pal);
      return new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color(pal.main),
        emissiveIntensity: 0.45,
        roughness: 0.42,
        metalness: 0.05,
        transparent: true,
        alphaTest: 0.25,
        side: THREE.DoubleSide,
      });
    });

    const bMat = new THREE.MeshStandardMaterial({
      color: '#2b2019',
      roughness: 0.8,
    });

    const list = [];
    for (let i = 0; i < count; i++) {
      const mat = mats[i % mats.length];
      // Realistic wingspan ~12-17cm (geometry span is ~0.176m -> scale 0.68..0.98)
      const scale = 0.68 + rng() * 0.3;
      const rig = createButterflyRig(mat, bMat, scale);

      const startT = rng() * 0.25;
      const pathPt = walkPath.getPointAt(startT);
      const pos = new THREE.Vector3(
        pathPt.x + (rng() - 0.5) * 9,
        getTerrainHeight(pathPt.x, pathPt.z) + 0.85 + rng() * 1.15,
        pathPt.z + (rng() - 0.3) * 16
      );

      rig.group.position.copy(pos);

      list.push({
        rig,
        pos,
        vel: new THREE.Vector3(0, 0, 0),
        target: pos.clone().add(new THREE.Vector3((rng() - 0.5) * 5, 0.2, 4)),
        state: i % 4 === 0 ? 'approach' : 'flying', // flying | approach | land | rest | takeoff
        timer: 1.5 + rng() * 4,
        flapPhase: rng() * Math.PI * 2,
        flapSpeed: 13 + rng() * 6,
        anchor: null,
        passClose: i % 5 === 0, // ~20% periodically glide close past the viewer!
        seed: rng() * 100,
      });
    }

    return { agents: list, materials: mats, bodyMat: bMat };
  }, [count]);

  const tmpDir = useMemo(() => new THREE.Vector3(), []);
  const tmpTarget = useMemo(() => new THREE.Vector3(), []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const time = state.clock.getElapsedTime();
    const cam = state.camera.position;
    const anchors = getFlowerAnchors();

    // Gently retire garden butterflies once we reach the Sunset Valley / Moonlit Cliff
    if (containerRef.current) {
      containerRef.current.visible = cam.z < GARDEN_END_Z + 22;
      if (!containerRef.current.visible) return;
    }

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      a.timer -= dt;

      // Respawn gracefully ahead along the camera corridor if butterfly drifted far behind/away
      const dz = a.pos.z - cam.z;
      const dx = a.pos.x - cam.x;
      if (dz < -7 || dz > 42 || Math.abs(dx) > 28) {
        a.pos.set(
          cam.x + Math.sin(time + a.seed) * 6 + (Math.random() - 0.5) * 8,
          getTerrainHeight(cam.x, cam.z + 18) + 1.0 + Math.random() * 1.1,
          cam.z + 12 + Math.random() * 20
        );
        a.state = 'flying';
        a.anchor = null;
        a.timer = 2.0 + Math.random() * 3.0;
        a.target.set(
          cam.x + (Math.random() - 0.5) * 7,
          a.pos.y + (Math.random() - 0.5) * 0.5,
          cam.z + 6 + Math.random() * 16
        );
      }

      let flapAngle = 0;

      if (a.state === 'flying') {
        a.flapPhase += dt * a.flapSpeed;
        flapAngle = Math.sin(a.flapPhase) * 0.92 + 0.16;

        tmpDir.subVectors(a.target, a.pos);
        const dist = tmpDir.length();
        if (dist < 0.6 || a.timer <= 0) {
          if (anchors.length > 0 && Math.random() < 0.45 && !a.passClose) {
            // Find a flower anchor ahead of camera
            let best = null;
            for (let tries = 0; tries < 10; tries++) {
              const cand = anchors[Math.floor(Math.random() * anchors.length)];
              if (cand.z > cam.z + 0.5 && cand.z < cam.z + 24 && Math.abs(cand.x - cam.x) < 11) {
                best = cand;
                break;
              }
            }
            if (best) {
              a.anchor = best;
              a.state = 'approach';
              a.timer = 6.0;
            }
          }

          if (a.state === 'flying') {
            if (a.passClose && Math.random() < 0.55) {
              // Swoop gracefully close past the viewer for magical depth!
              const side = Math.sin(time * 0.7 + a.seed) > 0 ? 1 : -1;
              a.target.set(
                cam.x + side * (0.55 + Math.random() * 1.4),
                cam.y + (Math.random() - 0.3) * 0.45,
                cam.z + 1.4 + Math.random() * 3.0
              );
            } else {
              a.target.set(
                cam.x + (Math.random() - 0.5) * 14,
                getTerrainHeight(a.pos.x, a.pos.z) + 0.72 + Math.random() * 1.45,
                cam.z + 3 + Math.random() * 20
              );
            }
            a.timer = 2.5 + Math.random() * 3.5;
          }
        }

        if (dist > 0.01) {
          tmpDir.normalize();
          // Organic bobbing fluttering path
          tmpDir.x += Math.sin(time * 2.4 + a.seed) * 0.25;
          tmpDir.y += Math.sin(time * 4.2 + a.seed * 1.7) * 0.22;
          tmpDir.normalize();
          a.vel.lerp(tmpDir.multiplyScalar(a.passClose ? 1.55 : 1.15), dt * 3.0);
        }
        a.pos.addScaledVector(a.vel, dt);
        const wind = getWindJS(a.pos.x, a.pos.z, time, 0.35);
        a.pos.x += wind.x * dt * 0.6;
        a.pos.z += wind.z * dt * 0.6;

        // Clamp gently above ground
        const minGround = getTerrainHeight(a.pos.x, a.pos.z) + 0.32;
        if (a.pos.y < minGround) a.pos.y = minGround;

        a.rig.group.position.copy(a.pos);
        if (a.vel.lengthSq() > 0.001) {
          a.rig.group.rotation.set(
            Math.sin(a.flapPhase) * 0.14 - a.vel.y * 0.16,
            Math.atan2(a.vel.x, a.vel.z),
            Math.sin(time * 3 + a.seed) * 0.18
          );
        }
      } else if (a.state === 'approach' && a.anchor) {
        const w = getWindJS(a.anchor.baseX, a.anchor.baseZ, time, 1.0);
        tmpTarget.set(a.anchor.x + w.x, a.anchor.y + 0.045 + w.y, a.anchor.z + w.z);
        tmpDir.subVectors(tmpTarget, a.pos);
        const dist = tmpDir.length();

        a.flapPhase += dt * (a.flapSpeed * 1.15);
        flapAngle = Math.sin(a.flapPhase) * 0.85 + 0.2;

        if (dist < 0.09 || a.timer <= 0) {
          a.state = dist < 0.14 ? 'rest' : 'flying';
          a.timer = 2.8 + Math.random() * 4.2;
        } else {
          tmpDir.normalize();
          const speed = Math.min(1.1, Math.max(0.28, dist * 1.4));
          a.vel.lerp(tmpDir.multiplyScalar(speed), dt * 4.5);
          a.pos.addScaledVector(a.vel, dt);
          a.rig.group.position.copy(a.pos);
          a.rig.group.rotation.set(0.1, Math.atan2(a.vel.x, a.vel.z), 0);
        }
      } else if (a.state === 'rest' && a.anchor) {
        // Ride the exact wind sway of the perched flower!
        const w = getWindJS(a.anchor.baseX, a.anchor.baseZ, time, 1.0);
        a.pos.set(a.anchor.x + w.x, a.anchor.y + 0.032 + w.y, a.anchor.z + w.z);
        a.rig.group.position.copy(a.pos);

        // Slow languid breathing wing opening/closing while resting
        a.flapPhase += dt * 1.65;
        flapAngle = 0.28 + (Math.sin(a.flapPhase) * 0.5 + 0.5) * 0.58;
        a.rig.group.rotation.set(w.z * 0.8, a.seed, -w.x * 0.8);

        if (a.timer <= 0) {
          a.state = 'takeoff';
          a.timer = 0.85;
          a.vel.set((Math.random() - 0.5) * 0.6, 0.9, (Math.random() - 0.3) * 0.7);
        }
      } else {
        // Takeoff
        a.flapPhase += dt * (a.flapSpeed * 1.45);
        flapAngle = Math.sin(a.flapPhase) * 1.05 + 0.15;
        a.pos.addScaledVector(a.vel, dt);
        a.rig.group.position.copy(a.pos);
        a.rig.group.rotation.set(-0.22, Math.atan2(a.vel.x, a.vel.z), 0);

        if (a.timer <= 0) {
          a.state = 'flying';
          a.anchor = null;
          a.timer = 3.0 + Math.random() * 3.0;
          a.target.set(
            cam.x + (Math.random() - 0.5) * 12,
            getTerrainHeight(a.pos.x, a.pos.z) + 0.95 + Math.random() * 1.2,
            cam.z + 4 + Math.random() * 18
          );
        }
      }

      a.rig.rightWing.rotation.z = flapAngle;
      a.rig.leftWing.rotation.z = -flapAngle;
    }
  });

  return (
    <group ref={containerRef} name="butterflies">
      {agents.map((a, idx) => (
        <primitive key={idx} object={a.rig.group} />
      ))}
    </group>
  );
}
