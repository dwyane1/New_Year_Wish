import React, { useEffect, useRef } from 'react';
import { ValleyEngine } from './ValleyEngine.js';
import { DURATION } from './camera.js';
import { getValleyQualityPreset } from '../config/qualityPresets.js';
import { useGardenStore } from '../state/useGardenStore.js';

// Pure scroll/swipe-controlled Mountain Valley:
// - Camera NEVER moves on its own — stays serenely wherever the user stops scrolling!
// - Smooth inertial damping for silky lag-free mouse wheel & touch swipe scrolling
// - Ambient butterflies, water ripples, petals & glowing lanterns keep gently animating in place
// - Transitions smoothly to Act 3 (Cliffside Bench & Wish) only when scrolled to the very end
export function ValleyScene() {
  const canvasRef = useRef(null);
  const engineRef = useRef(null);
  const progressRef = useRef(0);
  const targetProgressRef = useRef(0);
  const animTimeRef = useRef(0);
  const lookRef = useRef({ yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0 });
  const touchYRef = useRef(null);
  const autoAdvancedRef = useRef(false);

  const qualityName = useGardenStore((s) => s.qualityName);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let engine;
    let rafId = 0;
    let cancelled = false;
    autoAdvancedRef.current = false;
    progressRef.current = 0;
    targetProgressRef.current = 0;
    animTimeRef.current = 0;

    const st = useGardenStore.getState();
    st.setValleyReady(false);
    st.setValleyError(null);

    const initialQ = getValleyQualityPreset(st.qualityName);

    try {
      engine = new ValleyEngine(canvas);
      engineRef.current = engine;
      engine.resize(window.innerWidth, window.innerHeight, initialQ.maxDpr);
    } catch (err) {
      st.setValleyError(err instanceof Error ? err.message : 'Unable to start WebGL2 valley renderer.');
      return;
    }

    engine
      .init(initialQ)
      .then(() => {
        if (cancelled) return;
        engine.resize(window.innerWidth, window.innerHeight, initialQ.maxDpr);
        engine.render(0, 0, 0, 0);
        useGardenStore.getState().setValleyReady(true);
        useGardenStore.getState().markSceneReady('valley');

        let last = performance.now();
        const tick = (now) => {
          if (cancelled) return;
          const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
          last = now;

          // Decoupled gentle ambient life clock (butterflies, lanterns, water shimmer keep moving!)
          animTimeRef.current += dt;

          // Smooth inertial damping ONLY toward the user's scrolled target (zero auto-movement!)
          const scrollEase = 1 - Math.exp(-dt * 6.5);
          progressRef.current += (targetProgressRef.current - progressRef.current) * scrollEase;

          if (targetProgressRef.current >= DURATION - 0.15 && progressRef.current >= DURATION - 0.55 && !autoAdvancedRef.current) {
            autoAdvancedRef.current = true;
            useGardenStore.getState().goToScene('cliff', { openWish: true });
          }

          // Smooth damped cursor-follow look
          const lk = lookRef.current;
          const lookEase = 1 - Math.exp(-dt * 5.0);
          lk.yaw += (lk.targetYaw - lk.yaw) * lookEase;
          lk.pitch += (lk.targetPitch - lk.pitch) * lookEase;

          engine.render(progressRef.current, lk.yaw, lk.pitch, animTimeRef.current);
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      })
      .catch((err) => {
        if (!cancelled) {
          useGardenStore
            .getState()
            .setValleyError(err instanceof Error ? err.message : 'Failed to load mountain valley assets.');
        }
      });

    const onResize = () => {
      if (!engineRef.current) return;
      const q = getValleyQualityPreset(useGardenStore.getState().qualityName);
      engineRef.current.resize(window.innerWidth, window.innerHeight, q.maxDpr);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    // Wheel scroll smoothly updates target progress (clamped delta so trackpad bursts feel silky)
    const onWheel = (e) => {
      if (e.target !== canvas) return;
      e.preventDefault();
      const clampedDelta = Math.max(-180, Math.min(180, e.deltaY));
      targetProgressRef.current = Math.max(
        0,
        Math.min(DURATION, targetProgressRef.current + clampedDelta * 0.0085)
      );
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });

    // Touch swipe up/down on phones smoothly updates target progress
    const onTouchStart = (e) => {
      if (e.touches.length === 1) {
        touchYRef.current = e.touches[0].clientY;
      }
    };
    const onTouchMove = (e) => {
      if (touchYRef.current === null || e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      const dy = touchYRef.current - y;
      touchYRef.current = y;
      if (Math.abs(dy) > 1) {
        targetProgressRef.current = Math.max(
          0,
          Math.min(DURATION, targetProgressRef.current + dy * 0.024)
        );
      }
    };
    const onTouchEnd = () => {
      touchYRef.current = null;
    };

    // Subtle cursor-follow look (desktop only)
    const onPointerMove = (e) => {
      if (e.pointerType === 'touch') return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      lookRef.current.targetYaw = -nx * 0.22;
      lookRef.current.targetPitch = -ny * 0.13;
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('pointermove', onPointerMove);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !engine.heightData) return;
    const preset = getValleyQualityPreset(qualityName);
    engine.setQuality(preset);
    engine.resize(window.innerWidth, window.innerHeight, preset.maxDpr);
    engine.render(progressRef.current, lookRef.current.yaw, lookRef.current.pitch, animTimeRef.current);
  }, [qualityName]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        background: 'linear-gradient(180deg, #5e3866 0%, #c87b64 55%, #f2b47c 100%)',
      }}
    />
  );
}
