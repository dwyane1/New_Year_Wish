import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getTerrainHeight, getPathCenterX, PATH_LENGTH_Z, walkPath } from '../world/PathCurve';
import { createRNG } from '../world/mathUtils';

function createRabbitRig(furColor = '#c8b49a', bellyColor = '#ece2d3') {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const furMat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.92, metalness: 0.0 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: bellyColor, roughness: 0.95, metalness: 0.0 });
  const innerEarMat = new THREE.MeshStandardMaterial({ color: '#dfb1a8', roughness: 0.85 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#1b1412', roughness: 0.18, metalness: 0.1 });
  const noseMat = new THREE.MeshStandardMaterial({ color: '#d89b96', roughness: 0.6 });

  // Plump rounded torso
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), furMat);
  body.scale.set(0.86, 0.82, 1.32);
  body.position.set(0, 0.16, 0);
  body.castShadow = true;
  bodyGroup.add(body);

  // Soft haunches
  const rump = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 7), furMat);
  rump.scale.set(0.95, 0.9, 1.0);
  rump.position.set(0, 0.15, -0.09);
  bodyGroup.add(rump);

  // Fluffy cotton tail
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), bellyMat);
  tail.position.set(0, 0.16, -0.22);
  bodyGroup.add(tail);

  // Head pivot for cute sniffing/looking nods
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.25, 0.13);
  bodyGroup.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.092, 10, 8), furMat);
  head.scale.set(0.92, 0.9, 1.12);
  head.position.set(0, 0.02, 0.04);
  head.castShadow = true;
  headPivot.add(head);

  // Snout / cheeks
  const snout = new THREE.Mesh(new THREE.SphereGeometry(0.048, 7, 6), bellyMat);
  snout.scale.set(1.1, 0.78, 1.0);
  snout.position.set(0, -0.005, 0.115);
  headPivot.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 5), noseMat);
  nose.position.set(0, 0.008, 0.16);
  headPivot.add(nose);

  // Shiny dark eyes
  [-0.062, 0.062].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), eyeMat);
    eye.position.set(ex, 0.042, 0.088);
    headPivot.add(eye);
  });

  // Long expressive ears
  const earGeo = new THREE.CapsuleGeometry(0.024, 0.14, 4, 6);
  const innerGeo = new THREE.CapsuleGeometry(0.013, 0.11, 3, 5);
  const ears = [];
  [-0.042, 0.042].forEach((ex, i) => {
    const ep = new THREE.Group();
    ep.position.set(ex, 0.085, 0.01);
    ep.rotation.set(-0.28, 0, i === 0 ? 0.24 : -0.24);
    const outer = new THREE.Mesh(earGeo, furMat);
    outer.position.y = 0.08;
    const inner = new THREE.Mesh(innerGeo, innerEarMat);
    inner.position.set(0, 0.08, 0.016);
    ep.add(outer, inner);
    headPivot.add(ep);
    ears.push(ep);
  });

  // Front & hind legs
  const frontLegs = [];
  [-0.055, 0.055].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.075, 3, 5), furMat);
    leg.position.set(lx, 0.06, 0.12);
    bodyGroup.add(leg);
    frontLegs.push(leg);
  });

  const backLegs = [];
  [-0.075, 0.075].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), furMat);
    leg.scale.set(0.68, 0.55, 1.55);
    leg.position.set(lx, 0.045, -0.07);
    bodyGroup.add(leg);
    backLegs.push(leg);
  });

  return { root, bodyGroup, headPivot, nose, ears, frontLegs, backLegs };
}

const FUR_COLORS = [
  ['#c9b296', '#efe5d6'],
  ['#a98d73', '#e4d5c4'],
  ['#dcd2c4', '#f7f3ed'],
  ['#b79f88', '#eae0d2'],
];

export function Rabbits({ count = 3 }) {
  const agents = useMemo(() => {
    const rng = createRNG(7171);
    const list = [];

    for (let i = 0; i < count; i++) {
      const [fur, belly] = FUR_COLORS[i % FUR_COLORS.length];
      const rig = createRabbitRig(fur, belly);
      const t = 0.04 + (i / Math.max(1, count)) * 0.65;
      const pt = walkPath.getPointAt(Math.min(0.95, t));
      const side = i % 2 === 0 ? -1 : 1;
      const pos = new THREE.Vector3(pt.x + side * (1.2 + rng() * 2.2), getTerrainHeight(pt.x, pt.z), pt.z);
      rig.root.position.copy(pos);

      list.push({
        rig,
        pos,
        start: pos.clone(),
        target: pos.clone(),
        state: i === 0 ? 'hop' : 'idle', // idle | sniff | hop | hide
        timer: 1.0 + rng() * 2.5,
        hopProgress: 0,
        hopDuration: 0.48,
        hopHeight: 0.24,
        yaw: side > 0 ? -Math.PI * 0.45 : Math.PI * 0.45,
        targetYaw: 0,
        pathT: t,
        seed: rng() * 50,
      });
    }

    return list;
  }, [count]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const time = state.clock.getElapsedTime();
    const cam = state.camera.position;

    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      a.timer -= dt;

      // Gently relocate rabbits that fall far behind the viewer so you spot them along the journey
      if (a.pos.z < cam.z - 10) {
        const nextZ = Math.min(PATH_LENGTH_Z - 4, cam.z + 8 + i * 5);
        const side = Math.random() < 0.5 ? -1 : 1;
        const centerX = getPathCenterX(nextZ);
        a.pos.set(centerX + side * (1.2 + Math.random() * 1.8), 0, nextZ);
        a.pos.y = getTerrainHeight(a.pos.x, a.pos.z);
        a.state = 'idle';
        a.timer = 1.2 + Math.random() * 1.5;
      }

      if (a.state === 'idle') {
        a.rig.bodyGroup.position.y = Math.sin(time * 2.5 + a.seed) * 0.008;
        a.rig.bodyGroup.rotation.x = 0;
        a.rig.headPivot.rotation.set(Math.sin(time * 1.4 + a.seed) * 0.06, Math.sin(time * 0.8 + a.seed) * 0.22, 0);
        a.rig.ears[0].rotation.x = -0.28 + Math.sin(time * 2.0 + a.seed) * 0.05;
        a.rig.ears[1].rotation.x = -0.28 + Math.sin(time * 2.2 + a.seed + 0.5) * 0.05;

        if (a.timer <= 0) {
          const r = Math.random();
          if (r < 0.42) {
            a.state = 'sniff';
            a.timer = 1.8 + Math.random() * 2.0;
          } else if (r < 0.82) {
            a.state = 'hop';
            a.start.copy(a.pos);
            // Occasionally hop right across the path ahead!
            const centerX = getPathCenterX(a.pos.z + 2);
            const toOtherSide = Math.random() < 0.55;
            const destX = toOtherSide
              ? centerX + (a.pos.x > centerX ? -1 : 1) * (1.4 + Math.random() * 2.2)
              : a.pos.x + (Math.random() - 0.5) * 2.4;
            const destZ = a.pos.z + (Math.random() - 0.25) * 2.8;
            a.target.set(destX, getTerrainHeight(destX, destZ), destZ);
            a.targetYaw = Math.atan2(a.target.x - a.start.x, a.target.z - a.start.z);
            a.hopProgress = 0;
            a.hopDuration = 0.44 + Math.random() * 0.16;
            a.hopHeight = 0.22 + Math.random() * 0.1;
          } else {
            a.state = 'hide';
            a.timer = 2.6 + Math.random() * 2.8;
          }
        }
      } else if (a.state === 'sniff') {
        a.rig.headPivot.rotation.set(0.28 + Math.sin(time * 6.5 + a.seed) * 0.08, Math.sin(time * 2.2 + a.seed) * 0.15, 0);
        a.rig.nose.scale.setScalar(1 + Math.sin(time * 18 + a.seed) * 0.18);
        a.rig.ears[0].rotation.x = -0.18;
        a.rig.ears[1].rotation.x = -0.22;
        if (a.timer <= 0) {
          a.rig.nose.scale.setScalar(1);
          a.state = 'idle';
          a.timer = 1.0 + Math.random() * 1.8;
        }
      } else if (a.state === 'hide') {
        // Tuck softly down among the stems
        a.rig.bodyGroup.position.y = THREE.MathUtils.lerp(a.rig.bodyGroup.position.y, -0.055, dt * 4);
        a.rig.headPivot.rotation.set(0.22, 0, 0);
        a.rig.ears[0].rotation.x = -0.95;
        a.rig.ears[1].rotation.x = -0.98;
        if (a.timer <= 0) {
          a.state = 'idle';
          a.timer = 1.2 + Math.random() * 1.5;
        }
      } else if (a.state === 'hop') {
        a.hopProgress += dt / a.hopDuration;
        const t = Math.min(1, a.hopProgress);
        const arc = Math.sin(t * Math.PI);

        a.pos.x = THREE.MathUtils.lerp(a.start.x, a.target.x, t);
        a.pos.z = THREE.MathUtils.lerp(a.start.z, a.target.z, t);
        a.pos.y = getTerrainHeight(a.pos.x, a.pos.z) + arc * a.hopHeight;

        a.yaw = THREE.MathUtils.lerp(a.yaw, a.targetYaw, dt * 10);
        a.rig.bodyGroup.position.y = 0;
        a.rig.bodyGroup.rotation.x = Math.cos(t * Math.PI) * -0.28;
        a.rig.ears[0].rotation.x = -0.58 + arc * -0.22;
        a.rig.ears[1].rotation.x = -0.58 + arc * -0.22;
        a.rig.frontLegs.forEach((l) => {
          l.rotation.x = arc * -0.65;
        });
        a.rig.backLegs.forEach((l) => {
          l.rotation.x = arc * 0.72;
        });

        if (t >= 1) {
          a.pos.y = getTerrainHeight(a.pos.x, a.pos.z);
          a.rig.bodyGroup.rotation.x = 0;
          a.rig.frontLegs.forEach((l) => {
            l.rotation.x = 0;
          });
          a.rig.backLegs.forEach((l) => {
            l.rotation.x = 0;
          });
          a.state = Math.random() < 0.55 ? 'hop' : 'idle';
          if (a.state === 'hop') {
            a.start.copy(a.pos);
            a.target.set(
              a.pos.x + Math.sin(a.yaw) * (0.9 + Math.random() * 0.9),
              a.pos.y,
              a.pos.z + Math.cos(a.yaw) * (0.9 + Math.random() * 0.9)
            );
            a.hopProgress = 0;
          } else {
            a.timer = 1.4 + Math.random() * 2.2;
          }
        }
      }

      a.rig.root.position.copy(a.pos);
      a.rig.root.rotation.y = a.yaw;
    }
  });

  return (
    <group name="rabbits">
      {agents.map((a, idx) => (
        <primitive key={idx} object={a.rig.root} />
      ))}
    </group>
  );
}
