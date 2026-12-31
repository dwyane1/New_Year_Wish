import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import gsap from 'gsap';
import {
  walkPath,
  getTerrainHeight,
  CLIFF_HEIGHT,
  CLIFF_Z,
  ZONE_PROGRESS,
  getActiveZoneFromProgress,
} from '../world/PathCurve';
import { getInitialPathParam, getInitialSceneName } from '../config/qualityPresets';
import { useGardenStore } from '../state/useGardenStore';
import { wishStage } from '../world/wishAnchor';
import { getResponsiveFov } from '../hooks/useViewport';

function updateCliffWishStage(aspect) {
  const isPortrait = aspect < 0.95;
  const benchZ = CLIFF_Z;
  const camZ = benchZ - (isPortrait ? 5.65 : 4.52);
  const camY = CLIFF_HEIGHT + (isPortrait ? 1.66 : 1.56);
  const lookY = CLIFF_HEIGHT + (isPortrait ? 4.15 : 3.25);

  wishStage.camPos.set(0, camY, camZ);
  wishStage.girlPos.set(0, CLIFF_HEIGHT, benchZ);
  wishStage.forward.set(0, 0, 1);
  wishStage.right.set(-1, 0, 0);
  wishStage.lookTarget.set(0, lookY, benchZ + 12.2);
  wishStage.ready = true;
}

export function CameraController() {
  const { camera, size } = useThree();
  const progressRef = useRef(0.0);
  const targetProgressRef = useRef(0.0);
  const introActiveRef = useRef(false);
  const introTweenRef = useRef(null);
  const jumpTweenRef = useRef(null);
  const lookSmoothRef = useRef(new THREE.Vector3(0, 1.0, 10));
  const cursorSmoothRef = useRef({ x: 0, y: 0 });
  const touchStartYRef = useRef(null);
  const autoOpenedWishRef = useRef(false);
  const lastZoneRef = useRef('garden');
  const lastJumpIdRef = useRef(0);

  const selectedFlower = useGardenStore((s) => s.selectedFlower);
  const setSelectedFlower = useGardenStore((s) => s.setSelectedFlower);
  const selectedLantern = useGardenStore((s) => s.selectedLantern);
  const setSelectedLantern = useGardenStore((s) => s.setSelectedLantern);
  const pendingTargetProgress = useGardenStore((s) => s.pendingTargetProgress);
  const jumpId = useGardenStore((s) => s.jumpId);
  const setIntroDone = useGardenStore((s) => s.setIntroDone);
  const markInteracted = useGardenStore((s) => s.markInteracted);

  // Dynamically adapt FOV for mobile portrait vs desktop widescreen
  useEffect(() => {
    const aspect = size.height > 0 ? size.width / size.height : 16 / 9;
    const targetFov = getResponsiveFov(aspect);
    if (Math.abs(camera.fov - targetFov) > 0.2) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
    updateCliffWishStage(aspect);
    if (wishStage.version === 0) wishStage.version = 1;
  }, [camera, size.width, size.height]);

  // Smooth jump when user taps Garden / Valley / Cliff / Open your wish in top bar
  useEffect(() => {
    if (pendingTargetProgress === null || jumpId === lastJumpIdRef.current) return;
    lastJumpIdRef.current = jumpId;

    if (introTweenRef.current) {
      introTweenRef.current.kill();
      introActiveRef.current = false;
      setIntroDone(true);
    }

    if (jumpTweenRef.current) {
      jumpTweenRef.current.kill();
      jumpTweenRef.current = null;
    }
    targetProgressRef.current = pendingTargetProgress;
    // Also advance progress partway quickly when jumping far so arrival feels crisp & continuous (~1.4s glide!)
    if (Math.abs(progressRef.current - pendingTargetProgress) > 0.22) {
      jumpTweenRef.current = gsap.to(progressRef, {
        current: pendingTargetProgress,
        duration: 1.45,
        ease: 'power2.inOut',
        onComplete: () => {
          jumpTweenRef.current = null;
        },
      });
    }
    if (pendingTargetProgress >= 0.96) {
      wishStage.version += 1;
    }
    useGardenStore.getState().clearPendingJump();
  }, [pendingTargetProgress, jumpId, setIntroDone]);

  // Initial placement: direct ?p= / ?scene= / ?wish OR gentle 6s intro glide in Act 1 Flower Garden
  useEffect(() => {
    const pParam = getInitialPathParam();
    const initialScene = getInitialSceneName();
    const wishParam = new URLSearchParams(window.location.search).has('wish');
    const aspect = size.height > 0 ? size.width / size.height : 16 / 9;
    updateCliffWishStage(aspect);

    if (pParam !== null || initialScene !== 'garden' || wishParam) {
      const startP = pParam !== null ? pParam : ZONE_PROGRESS[initialScene] ?? 0;
      progressRef.current = startP;
      targetProgressRef.current = startP;
      const pt = walkPath.getPointAt(startP);
      const look = walkPath.getPointAt(Math.min(1, startP + 0.025));
      camera.position.copy(pt);
      lookSmoothRef.current.copy(look);
      if (initialScene === 'cliff' || wishParam) {
        camera.position.copy(wishStage.camPos);
        lookSmoothRef.current.copy(wishStage.lookTarget);
        wishStage.version += 1;
        autoOpenedWishRef.current = true;
      }
      camera.lookAt(lookSmoothRef.current);
      introActiveRef.current = false;
      setIntroDone(true);
    } else {
      const startPt = walkPath.getPointAt(0.0);
      const startLook = walkPath.getPointAt(0.03);
      const introState = {
        x: startPt.x - 0.5,
        y: startPt.y + 2.2,
        z: startPt.z - 2.4,
        lx: startLook.x,
        ly: startLook.y - 0.2,
        lz: startLook.z,
      };
      camera.position.set(introState.x, introState.y, introState.z);
      lookSmoothRef.current.set(introState.lx, introState.ly, introState.lz);
      camera.lookAt(lookSmoothRef.current);

      introActiveRef.current = true;
      introTweenRef.current = gsap.to(introState, {
        x: startPt.x,
        y: startPt.y,
        z: startPt.z,
        lx: startLook.x,
        ly: startLook.y,
        lz: startLook.z,
        duration: 6.0,
        ease: 'power2.inOut',
        onUpdate: () => {
          camera.position.set(introState.x, introState.y, introState.z);
          lookSmoothRef.current.set(introState.lx, introState.ly, introState.lz);
        },
        onComplete: () => {
          introActiveRef.current = false;
          setIntroDone(true);
        },
      });
    }

    return () => {
      if (introTweenRef.current) introTweenRef.current.kill();
    };
  }, [camera, setIntroDone]);

  // Continuous wheel scroll & touch swipe across the ENTIRE 700m path (never auto-runs!)
  useEffect(() => {
    const cancelIntro = () => {
      if (introActiveRef.current && introTweenRef.current) {
        introTweenRef.current.kill();
        introActiveRef.current = false;
        setIntroDone(true);
      }
      if (jumpTweenRef.current) {
        jumpTweenRef.current.kill();
        jumpTweenRef.current = null;
        targetProgressRef.current = progressRef.current;
      }
    };

    const handleWheel = (e) => {
      markInteracted();
      if (selectedFlower) {
        setSelectedFlower(null);
        return;
      }
      if (selectedLantern) return;
      cancelIntro();
      const clamped = Math.max(-180, Math.min(180, e.deltaY));
      targetProgressRef.current = Math.max(
        0,
        Math.min(1.0, targetProgressRef.current + clamped * 0.000105)
      );
    };

    const handleTouchStart = (e) => {
      if (e.touches.length === 1) touchStartYRef.current = e.touches[0].clientY;
    };

    const handleTouchMove = (e) => {
      if (selectedFlower || selectedLantern || touchStartYRef.current === null || e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      const dy = touchStartYRef.current - y;
      touchStartYRef.current = y;
      if (Math.abs(dy) > 1) {
        markInteracted();
        cancelIntro();
        targetProgressRef.current = Math.max(
          0,
          Math.min(1.0, targetProgressRef.current + dy * 0.00028)
        );
      }
    };

    const handleTouchEnd = () => {
      touchStartYRef.current = null;
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (selectedLantern) setSelectedLantern(null);
        else if (selectedFlower) setSelectedFlower(null);
        else if (useGardenStore.getState().isWishOpen) useGardenStore.getState().closeWish();
      }
    };

    window.addEventListener('wheel', handleWheel, { passive: true });
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectedFlower, selectedLantern, setSelectedFlower, setSelectedLantern, setIntroDone, markInteracted]);

  const tmpPos = useRef(new THREE.Vector3());
  const tmpLook = useRef(new THREE.Vector3());

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const time = state.clock.getElapsedTime();

    cursorSmoothRef.current.x = THREE.MathUtils.lerp(cursorSmoothRef.current.x, state.pointer.x, dt * 3.0);
    cursorSmoothRef.current.y = THREE.MathUtils.lerp(cursorSmoothRef.current.y, state.pointer.y, dt * 3.0);

    // Flower tap zoom-in (Act 1 only)
    if (selectedFlower) {
      if (introActiveRef.current && introTweenRef.current) {
        introTweenRef.current.kill();
        introActiveRef.current = false;
        setIntroDone(true);
      }
      const fPos = selectedFlower.position;
      const dx = camera.position.x - fPos.x;
      const dz = camera.position.z - fPos.z;
      const len = Math.max(Math.hypot(dx, dz), 0.001);
      const dist = Math.min(0.92, Math.max(0.58, selectedFlower.height * 0.85));

      tmpPos.current.set(
        fPos.x + (dx / len) * dist,
        Math.max(getTerrainHeight(fPos.x, fPos.z) + 0.35, fPos.y + 0.14),
        fPos.z + (dz / len) * dist
      );
      camera.position.lerp(tmpPos.current, dt * 3.6);
      lookSmoothRef.current.lerp(fPos, dt * 5.0);
      camera.lookAt(lookSmoothRef.current);
      return;
    }

    if (introActiveRef.current) {
      tmpLook.current.copy(lookSmoothRef.current);
      tmpLook.current.x += cursorSmoothRef.current.x * 1.1;
      tmpLook.current.y += cursorSmoothRef.current.y * 0.45;
      camera.lookAt(tmpLook.current);
      return;
    }

    // Silky inertial scroll damping — stops serenely wherever the user stops scrolling!
    const ease = 1 - Math.exp(-dt * 5.8);
    progressRef.current += (targetProgressRef.current - progressRef.current) * ease;
    const p = progressRef.current;

    // Update top-bar active zone highlight silently as you cross zones naturally
    const zone = getActiveZoneFromProgress(p);
    if (zone !== lastZoneRef.current) {
      lastZoneRef.current = zone;
      useGardenStore.getState().setActiveSceneSilent(zone);
      if (zone !== 'cliff') {
        autoOpenedWishRef.current = false;
      }
    }

    // Automatically open the wish right when arriving at the Cliffside Bench!
    if (p >= 0.95 && !autoOpenedWishRef.current) {
      autoOpenedWishRef.current = true;
      wishStage.version += 1;
      if (!useGardenStore.getState().isWishOpen) {
        useGardenStore.getState().openWish();
      }
    }

    // Blend seamlessly from path gaze -> elevated Cliffside Bench & Wish framing near p = 0.92..1.0
    const cliffBlend = THREE.MathUtils.clamp((p - 0.92) / 0.075, 0, 1);
    const cSmooth = cliffBlend * cliffBlend * (3 - 2 * cliffBlend);

    const pathPt = walkPath.getPointAt(p);
    const lookPt = walkPath.getPointAt(Math.min(1, p + 0.018));

    tmpPos.current.set(
      pathPt.x + Math.sin(time * 0.42) * 0.05,
      pathPt.y + Math.sin(time * 0.8) * 0.022,
      pathPt.z
    );
    tmpPos.current.lerp(wishStage.camPos, cSmooth);
    camera.position.lerp(tmpPos.current, dt * 4.2);

    const yawOff = cursorSmoothRef.current.x * (zone === 'cliff' ? 1.8 : 3.2);
    const pitchOff = cursorSmoothRef.current.y * (zone === 'cliff' ? 0.9 : 1.05);

    tmpLook.current.set(lookPt.x + yawOff, lookPt.y + pitchOff - 0.12, lookPt.z);
    if (cSmooth > 0.001) {
      const cliffLook = new THREE.Vector3(
        wishStage.lookTarget.x - cursorSmoothRef.current.x * 1.65,
        wishStage.lookTarget.y + cursorSmoothRef.current.y * 0.85,
        wishStage.lookTarget.z
      );
      tmpLook.current.lerp(cliffLook, cSmooth);
    }
    lookSmoothRef.current.lerp(tmpLook.current, dt * 4.2);
    camera.lookAt(lookSmoothRef.current);
  });

  return null;
}
