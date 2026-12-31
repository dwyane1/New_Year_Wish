import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { EffectComposer, Bloom, Vignette, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';

import { GoldenSky } from '../world/GoldenSky';
import { CliffLandscape } from './CliffLandscape';
import { CliffBenchAndGirl } from './CliffBenchAndGirl';
import { Fireworks } from '../world/Fireworks';
import { SkyLanterns } from '../world/SkyLanterns';
import { FireflyWishText } from '../world/FireflyWishText';
import { AtmosphereParticles } from '../world/AtmosphereParticles';
import { sharedWindUniforms } from '../shaders/windGLSL';
import { FOG_COLOR_NIGHT, FOG_DENSITY_NIGHT, SUN_OFFSET } from '../world/PathCurve';
import { wishStage } from '../world/wishAnchor';
import { getQualityPreset, isMobileDevice } from '../config/qualityPresets';
import { getResponsiveFov } from '../hooks/useViewport';
import { useGardenStore } from '../state/useGardenStore';

function CliffDriver() {
  const { camera, size } = useThree();
  const isWishOpen = useGardenStore((s) => s.isWishOpen);
  const cursorSmooth = useRef({ x: 0, y: 0 });
  const lookSmooth = useRef(new THREE.Vector3(0, 3.8, 16));
  const tmpTarget = useRef(new THREE.Vector3());
  const tmpLook = useRef(new THREE.Vector3());
  const readySignaledRef = useRef(false);
  const frameCountRef = useRef(0);

  // Snap environment smoothly into moonlit twilight sky upon entering the cliff overlook
  useEffect(() => {
    sharedWindUniforms.uNightMix.value = 1.0;
    sharedWindUniforms.uFogColor.value.set(FOG_COLOR_NIGHT);
    sharedWindUniforms.uFogDensity.value = FOG_DENSITY_NIGHT * 0.45; // crisp distant mountain panorama
  }, []);

  // Configure shared wishStage coordinates right behind the cliffside bench & seated girl!
  useEffect(() => {
    const aspect = size.height > 0 ? size.width / size.height : 16 / 9;
    const isPortrait = aspect < 0.95;

    const camZ = isPortrait ? -2.85 : -1.72;
    const camY = isPortrait ? 1.66 : 1.56;
    const lookY = isPortrait ? 4.15 : 3.25;

    wishStage.camPos.set(0, camY, camZ);
    wishStage.girlPos.set(0, 0, 2.8);
    wishStage.forward.set(0, 0, 1);
    wishStage.right.set(-1, 0, 0);
    wishStage.lookTarget.set(0, lookY, 15.0);
    wishStage.version += 1;
    wishStage.ready = true;

    camera.position.copy(wishStage.camPos);
    camera.fov = getResponsiveFov(aspect);
    camera.updateProjectionMatrix();
    lookSmooth.current.copy(wishStage.lookTarget);
    camera.lookAt(wishStage.lookTarget);
  }, [camera, size.width, size.height, isWishOpen]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();
    sharedWindUniforms.uTime.value = t;
    sharedWindUniforms.uNightMix.value = THREE.MathUtils.lerp(
      sharedWindUniforms.uNightMix.value,
      1.0,
      dt * 3
    );

    cursorSmooth.current.x = THREE.MathUtils.lerp(cursorSmooth.current.x, state.pointer.x, dt * 2.5);
    cursorSmooth.current.y = THREE.MathUtils.lerp(cursorSmooth.current.y, state.pointer.y, dt * 2.5);

    // Subtle cinematic breathing glide behind the cliffside bench looking out over the valley & stars
    tmpTarget.current.set(
      wishStage.camPos.x + Math.sin(t * 0.28) * 0.14,
      wishStage.camPos.y + Math.sin(t * 0.45) * 0.03,
      wishStage.camPos.z
    );
    camera.position.lerp(tmpTarget.current, dt * 2.6);

    tmpLook.current.set(
      wishStage.lookTarget.x - cursorSmooth.current.x * 1.65,
      wishStage.lookTarget.y + cursorSmooth.current.y * 0.85,
      wishStage.lookTarget.z
    );
    lookSmooth.current.lerp(tmpLook.current, dt * 3.0);
    camera.lookAt(lookSmooth.current);

    if (!readySignaledRef.current) {
      frameCountRef.current += 1;
      if (frameCountRef.current >= 3) {
        readySignaledRef.current = true;
        useGardenStore.getState().markSceneReady('cliff');
      }
    }
  });

  return null;
}

export function CliffScene() {
  const qualityName = useGardenStore((s) => s.qualityName);
  const selectedLantern = useGardenStore((s) => s.selectedLantern);
  const setSelectedLantern = useGardenStore((s) => s.setSelectedLantern);
  const quality = useMemo(() => getQualityPreset(qualityName), [qualityName]);
  const maxDpr = isMobileDevice() ? Math.min(quality.dpr, 1.25) : quality.dpr;

  return (
    <Canvas
      dpr={[1, maxDpr]}
      shadows={quality.shadows}
      gl={{
        antialias: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 0.96,
        outputColorSpace: THREE.SRGBColorSpace,
      }}
      camera={{ position: [0, 1.48, -0.95], fov: 56, near: 0.12, far: 650 }}
      onPointerMissed={() => {
        if (window.__lastLanternSelectAt && performance.now() - window.__lastLanternSelectAt < 250) {
          return;
        }
        if (selectedLantern) setSelectedLantern(null);
      }}
    >
      <color attach="background" args={[FOG_COLOR_NIGHT]} />
      <fogExp2 attach="fog" args={[FOG_COLOR_NIGHT, 0.0042]} />

      <CliffDriver />

      {/* Crisp moonlit twilight lighting rig */}
      <ambientLight intensity={0.55} color="#7a94c8" />
      <hemisphereLight args={['#5273b5', '#1d2738', 0.65]} />
      <directionalLight
        position={[SUN_OFFSET.x * 0.25, SUN_OFFSET.y * 0.45, SUN_OFFSET.z * 0.25]}
        intensity={1.35}
        color="#bfd6ff"
        castShadow={quality.shadows}
        shadow-mapSize={[quality.shadowMapSize, quality.shadowMapSize]}
        shadow-bias={-0.0005}
      />

      {/* Moonlit starry sky dome (auto-framed for PC & portrait phones!) */}
      <GoldenSky />

      {/* Dramatic cliff edge, swaying wildflowers, canyon river, cloud sea & layered mountains */}
      <CliffLandscape />

      {/* Wooden & iron cliffside bench with glowing ground lantern & girl sitting watching the sky */}
      <CliffBenchAndGirl />

      {/* Gentle fireflies drifting around the cliff rim */}
      <AtmosphereParticles pollenCount={Math.round(quality.pollenCount * 0.45)} petalCount={24} lightShafts={false} />

      {/* Wish finale right above the mountain cliff! */}
      <Fireworks />
      <SkyLanterns />
      <FireflyWishText />

      {/* Razor-sharp sky (no DepthOfField blur on moon, stars, fireworks, lanterns or wish text!) */}
      <EffectComposer multisampling={quality.msaa} enableNormalPass={false}>
        {quality.bloom && (
          <Bloom
            mipmapBlur
            luminanceThreshold={1.04}
            luminanceSmoothing={0.32}
            intensity={0.24}
          />
        )}
        <Vignette eskil={false} offset={0.28} darkness={0.32} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </Canvas>
  );
}
