import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import gsap from 'gsap';
import { walkPath, getTerrainHeight } from '../world/PathCurve';
import { getInitialPathParam } from '../config/qualityPresets';
import { useGardenStore } from '../state/useGardenStore';
import { wishStage } from '../world/wishAnchor';
import { getResponsiveFov } from '../hooks/useViewport';

export function CameraController() {
  const { camera, size } = useThree();
  const progressRef = useRef(0.0);
  const introActiveRef = useRef(false);
  const introTweenRef = useRef(null);
  const lookSmoothRef = useRef(new THREE.Vector3(0, 1.0, 10));
  const cursorSmoothRef = useRef({ x: 0, y: 0 });
  const touchStartYRef = useRef(null);
  const lastScrollTimeRef = useRef(0);

  const selectedFlower = useGardenStore((s) => s.selectedFlower);
  const setSelectedFlower = useGardenStore((s) => s.setSelectedFlower);
  const selectedLantern = useGardenStore((s) => s.selectedLantern);
  const setSelectedLantern = useGardenStore((s) => s.setSelectedLantern);
  const isWishOpen = useGardenStore((s) => s.isWishOpen);
  const closeWish = useGardenStore((s) => s.closeWish);
  const setIntroDone = useGardenStore((s) => s.setIntroDone);
  const setCameraProgress = useGardenStore((s) => s.setCameraProgress);
  const markInteracted = useGardenStore((s) => s.markInteracted);

  // Dynamically adapt camera FOV whenever viewport resizes or rotates between PC & mobile
  useEffect(() => {
    const aspect = size.height > 0 ? size.width / size.height : 16 / 9;
    const targetFov = getResponsiveFov(aspect);
    if (Math.abs(camera.fov - targetFov) > 0.2) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
  }, [camera, size.width, size.height]);

  // Configure shared stage coordinates whenever Wish Mode opens (adapts framing for portrait phones!)
  const configureWishStage = (pVal) => {
    const pClamped = Math.max(0.05, Math.min(0.84, pVal));
    const camPt = walkPath.getPointAt(pClamped);
    const girlPt = walkPath.getPointAt(Math.min(0.95, pClamped + 0.036));
    const fwd = new THREE.Vector3().subVectors(girlPt, camPt);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, 1);
    fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x).normalize();

    const aspect = size.height > 0 ? size.width / size.height : 16 / 9;
    const isPortrait = aspect < 0.95;

    const groundCam = getTerrainHeight(camPt.x, camPt.z);
    const groundGirl = getTerrainHeight(girlPt.x, girlPt.z);

    // Pull camera slightly further back on portrait phones so girl, lanterns, moon & text fit comfortably
    const pullBack = isPortrait ? 1.7 : 0.0;
    wishStage.camPos.set(
      camPt.x - fwd.x * pullBack,
      groundCam + (isPortrait ? 1.15 : 1.02),
      camPt.z - fwd.z * pullBack
    );
    wishStage.girlPos.set(girlPt.x, groundGirl, girlPt.z);
    wishStage.forward.copy(fwd);
    wishStage.right.copy(right);
    wishStage.lookTarget.set(
      wishStage.camPos.x + fwd.x * 13.5,
      groundCam + (isPortrait ? 4.25 : 3.65),
      wishStage.camPos.z + fwd.z * 13.5
    );
    wishStage.version += 1;
    wishStage.ready = true;
  };

  useEffect(() => {
    if (isWishOpen) {
      if (introTweenRef.current) {
        introTweenRef.current.kill();
        introActiveRef.current = false;
        setIntroDone(true);
      }
      configureWishStage(progressRef.current);
    }
  }, [isWishOpen, setIntroDone]);

  // Initial placement: either direct URL ?p=0.3 / ?wish jump, or silky 8-second GSAP intro glide
  useEffect(() => {
    const pParam = getInitialPathParam();
    const wishParam = new URLSearchParams(window.location.search).has('wish');

    if (pParam !== null || wishParam) {
      const startP = pParam !== null ? pParam : 0.18;
      progressRef.current = startP;
      const pt = walkPath.getPointAt(startP);
      const look = walkPath.getPointAt(Math.min(1, startP + 0.03));
      camera.position.copy(pt);
      lookSmoothRef.current.copy(look);
      camera.lookAt(look);
      introActiveRef.current = false;
      setIntroDone(true);
      setCameraProgress(startP);
      if (wishParam) {
        configureWishStage(startP);
        camera.position.copy(wishStage.camPos);
        lookSmoothRef.current.copy(wishStage.lookTarget);
        camera.lookAt(wishStage.lookTarget);
      }
    } else {
      const startPt = walkPath.getPointAt(0.0);
      const startLook = walkPath.getPointAt(0.045);

      // Start gently just above the blossoms, gliding seamlessly down to flower height (~0.92m)
      const introState = {
        x: startPt.x - 0.6,
        y: startPt.y + 2.35,
        z: startPt.z - 2.6,
        lx: startLook.x,
        ly: startLook.y - 0.25,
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
        duration: 8.0,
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
      if (introTweenRef.current) {
        introTweenRef.current.kill();
      }
    };
  }, [camera, setIntroDone, setCameraProgress]);

  // Mouse wheel, touch drag, and keyboard Escape to return from inspection
  useEffect(() => {
    const cancelIntroIfUserMoves = () => {
      if (introActiveRef.current && introTweenRef.current) {
        introTweenRef.current.kill();
        introActiveRef.current = false;
        setIntroDone(true);
      }
    };

    const handleWheel = (e) => {
      markInteracted();
      if (isWishOpen) return;
      if (selectedFlower) {
        setSelectedFlower(null);
        return;
      }
      cancelIntroIfUserMoves();
      const delta = e.deltaY * 0.00018;
      progressRef.current = Math.max(0, Math.min(0.985, progressRef.current + delta));
      lastScrollTimeRef.current = performance.now();
      setCameraProgress(progressRef.current);
    };

    const handleTouchStart = (e) => {
      if (e.touches.length === 1) {
        touchStartYRef.current = e.touches[0].clientY;
      }
    };

    const handleTouchMove = (e) => {
      if (isWishOpen || selectedFlower || touchStartYRef.current === null || e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      const dy = touchStartYRef.current - y;
      touchStartYRef.current = y;
      if (Math.abs(dy) > 1) {
        markInteracted();
        cancelIntroIfUserMoves();
        progressRef.current = Math.max(0, Math.min(0.985, progressRef.current + dy * 0.00045));
        lastScrollTimeRef.current = performance.now();
      }
    };

    const handleTouchEnd = () => {
      touchStartYRef.current = null;
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (selectedLantern) setSelectedLantern(null);
        else if (isWishOpen) closeWish();
        else if (selectedFlower) setSelectedFlower(null);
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
  }, [selectedLantern, setSelectedLantern, isWishOpen, closeWish, selectedFlower, setSelectedFlower, setIntroDone, setCameraProgress, markInteracted]);

  const tmpPos = useRef(new THREE.Vector3());
  const tmpLook = useRef(new THREE.Vector3());
  const tmpTarget = useRef(new THREE.Vector3());

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const time = state.clock.getElapsedTime();

    // Smooth damped cursor look (yaw & gentle pitch)
    cursorSmoothRef.current.x = THREE.MathUtils.lerp(cursorSmoothRef.current.x, state.pointer.x, dt * 3.0);
    cursorSmoothRef.current.y = THREE.MathUtils.lerp(cursorSmoothRef.current.y, state.pointer.y, dt * 3.0);

    if (isWishOpen && wishStage.ready) {
      // Frame the girl standing on the flower path gazing up at fireworks, hearts & "Happy New Year 2027"
      const swayX = Math.sin(time * 0.35) * 0.08;
      const swayY = Math.sin(time * 0.52) * 0.025;
      tmpTarget.current
        .copy(wishStage.camPos)
        .addScaledVector(wishStage.right, swayX)
        .add(new THREE.Vector3(0, swayY, 0));
      camera.position.lerp(tmpTarget.current, dt * 2.4);

      tmpLook.current
        .copy(wishStage.lookTarget)
        .addScaledVector(wishStage.right, cursorSmoothRef.current.x * 1.45);
      tmpLook.current.y += cursorSmoothRef.current.y * 0.75;
      lookSmoothRef.current.lerp(tmpLook.current, dt * 2.8);
      camera.lookAt(lookSmoothRef.current);
      return;
    }

    if (selectedFlower) {
      // Cancel intro cleanly if user clicks a flower right away
      if (introActiveRef.current && introTweenRef.current) {
        introTweenRef.current.kill();
        introActiveRef.current = false;
        setIntroDone(true);
      }

      const fPos = selectedFlower.position;
      // Approach smoothly from the side facing the camera, staying above ground & at intimate eye distance
      const dirToCamX = camera.position.x - fPos.x;
      const dirToCamZ = camera.position.z - fPos.z;
      const len = Math.max(Math.hypot(dirToCamX, dirToCamZ), 0.001);
      const dist = Math.min(0.92, Math.max(0.58, selectedFlower.height * 0.85));

      tmpPos.current.set(
        fPos.x + (dirToCamX / len) * dist,
        Math.max(getTerrainHeight(fPos.x, fPos.z) + 0.35, fPos.y + 0.14),
        fPos.z + (dirToCamZ / len) * dist
      );

      camera.position.lerp(tmpPos.current, dt * 3.6);
      lookSmoothRef.current.lerp(fPos, dt * 5.0);
      camera.lookAt(lookSmoothRef.current);
      return;
    }

    if (introActiveRef.current) {
      // During the 8s GSAP glide, allow delicate cursor peek without fighting the path tween
      tmpLook.current.copy(lookSmoothRef.current);
      tmpLook.current.x += cursorSmoothRef.current.x * 1.1;
      tmpLook.current.y += cursorSmoothRef.current.y * 0.45;
      camera.lookAt(tmpLook.current);
      return;
    }

    // Slow serene idle drift when untouched
    const idleFactor = performance.now() - lastScrollTimeRef.current > 2400 ? 1 : 0.15;
    progressRef.current += dt * 0.0022 * idleFactor;
    if (progressRef.current > 0.96) {
      progressRef.current = 0.0;
    }

    const p = progressRef.current;
    const pathPt = walkPath.getPointAt(p);
    const lookPt = walkPath.getPointAt(Math.min(1, p + 0.04));

    // Tiny breathing cadence as if walking inside the meadow
    const bobY = Math.sin(time * 0.85) * 0.022;
    const swayX = Math.sin(time * 0.42) * 0.04;

    tmpTarget.current.set(pathPt.x + swayX, pathPt.y + bobY, pathPt.z);
    camera.position.lerp(tmpTarget.current, dt * 3.2);

    // Damped cursor steering toward left/right/up/down without ever leaving the garden floor
    const yawOffset = cursorSmoothRef.current.x * 3.1;
    const pitchOffset = cursorSmoothRef.current.y * 1.05;
    tmpLook.current.set(lookPt.x + yawOffset, lookPt.y + pitchOffset - 0.18, lookPt.z);
    lookSmoothRef.current.lerp(tmpLook.current, dt * 4.0);
    camera.lookAt(lookSmoothRef.current);
  });

  return null;
}
