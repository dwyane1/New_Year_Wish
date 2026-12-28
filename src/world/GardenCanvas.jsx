import React, { useMemo, useRef, useEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { EffectComposer, Bloom, DepthOfField, Vignette, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';

import { GoldenSky } from './GoldenSky';
import { Terrain } from './Terrain';
import { InstancedGrass } from './InstancedGrass';
import { FoliageLeaves } from './FoliageLeaves';
import { AtmosphereParticles } from './AtmosphereParticles';
import { InstancedFlowers3D } from '../flowers/InstancedFlowers3D';
import { FlowerAtlasCards } from '../flowers/FlowerAtlasCards';
import { HorizonFlowerSprites } from '../flowers/HorizonFlowerSprites';
import { Butterflies } from '../creatures/Butterflies';
import { Rabbits } from '../creatures/Rabbits';
import { WishGirl } from '../creatures/WishGirl';
import { Fireworks } from './Fireworks';
import { FireflyWishText } from './FireflyWishText';
import { SkyLanterns } from './SkyLanterns';
import { CameraController } from '../camera/CameraController';
import {
  FOG_COLOR,
  FOG_COLOR_NIGHT,
  FOG_DENSITY,
  FOG_DENSITY_NIGHT,
  SUN_OFFSET,
} from './PathCurve';
import { sharedWindUniforms } from '../shaders/windGLSL';
import { getQualityPreset, isMobileDevice } from '../config/qualityPresets';
import { useGardenStore } from '../state/useGardenStore';

// Single frame clock & lighting driver so wind, sky, fog, moon/sun & lights transition seamlessly
const DAY_FOG = new THREE.Color(FOG_COLOR);
const NIGHT_FOG = new THREE.Color(FOG_COLOR_NIGHT);
const DAY_AMBIENT = new THREE.Color('#ffe3c2');
const NIGHT_AMBIENT = new THREE.Color('#6a85bd');
const DAY_HEMI_SKY = new THREE.Color('#a9c2e8');
const NIGHT_HEMI_SKY = new THREE.Color('#4a69a8');
const DAY_HEMI_GROUND = new THREE.Color('#8a7a42');
const NIGHT_HEMI_GROUND = new THREE.Color('#192836');
const DAY_DIR = new THREE.Color('#ffc282');
const NIGHT_DIR = new THREE.Color('#b6d0ff');

function WindAndSunDriver({ dirLightRef, ambientRef, hemiRef, fogRef, bgRef, targetObj, isNightMode }) {
  useEffect(() => {
    if (dirLightRef.current && targetObj) {
      dirLightRef.current.target = targetObj;
    }
  }, [dirLightRef, targetObj]);

  // Snap initial mood immediately on load so ?mode=night opens straight into moonlit night
  const initializedRef = useRef(false);
  useEffect(() => {
    if (!initializedRef.current) {
      const m = isNightMode ? 1.0 : 0.0;
      sharedWindUniforms.uNightMix.value = m;
      sharedWindUniforms.uFogColor.value.copy(DAY_FOG).lerp(NIGHT_FOG, m);
      sharedWindUniforms.uFogDensity.value = THREE.MathUtils.lerp(FOG_DENSITY, FOG_DENSITY_NIGHT, m);
      if (fogRef.current) {
        fogRef.current.color.copy(sharedWindUniforms.uFogColor.value);
        fogRef.current.density = sharedWindUniforms.uFogDensity.value;
      }
      if (bgRef.current) {
        bgRef.current.copy(sharedWindUniforms.uFogColor.value);
      }
      initializedRef.current = true;
    }
  }, [isNightMode, fogRef, bgRef]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    sharedWindUniforms.uTime.value = state.clock.getElapsedTime();

    const targetMix = isNightMode ? 1.0 : 0.0;
    const mix = THREE.MathUtils.lerp(sharedWindUniforms.uNightMix.value, targetMix, dt * 3.2);
    sharedWindUniforms.uNightMix.value = Math.abs(mix - targetMix) < 0.001 ? targetMix : mix;

    const m = sharedWindUniforms.uNightMix.value;
    sharedWindUniforms.uFogColor.value.copy(DAY_FOG).lerp(NIGHT_FOG, m);
    sharedWindUniforms.uFogDensity.value = THREE.MathUtils.lerp(FOG_DENSITY, FOG_DENSITY_NIGHT, m);

    if (fogRef.current) {
      fogRef.current.color.copy(sharedWindUniforms.uFogColor.value);
      fogRef.current.density = sharedWindUniforms.uFogDensity.value;
    }
    if (bgRef.current) {
      bgRef.current.copy(sharedWindUniforms.uFogColor.value);
    }
    if (ambientRef.current) {
      ambientRef.current.color.copy(DAY_AMBIENT).lerp(NIGHT_AMBIENT, m);
      ambientRef.current.intensity = THREE.MathUtils.lerp(0.42, 0.58, m);
    }
    if (hemiRef.current) {
      hemiRef.current.color.copy(DAY_HEMI_SKY).lerp(NIGHT_HEMI_SKY, m);
      hemiRef.current.groundColor.copy(DAY_HEMI_GROUND).lerp(NIGHT_HEMI_GROUND, m);
      hemiRef.current.intensity = THREE.MathUtils.lerp(0.72, 0.62, m);
    }
    if (dirLightRef.current && targetObj) {
      dirLightRef.current.color.copy(DAY_DIR).lerp(NIGHT_DIR, m);
      dirLightRef.current.intensity = THREE.MathUtils.lerp(1.85, 1.35, m);
      const cam = state.camera.position;
      dirLightRef.current.position.set(
        cam.x + SUN_OFFSET.x * 0.2,
        SUN_OFFSET.y * 0.2,
        cam.z + SUN_OFFSET.z * 0.2
      );
      targetObj.position.set(cam.x, 0, cam.z + 10);
      targetObj.updateMatrixWorld();
    }
  });
  return null;
}

export function GardenCanvas() {
  const qualityName = useGardenStore((s) => s.qualityName);
  const isNightMode = useGardenStore((s) => s.isNightMode);
  const isWishOpen = useGardenStore((s) => s.isWishOpen);
  const selectedFlower = useGardenStore((s) => s.selectedFlower);
  const setSelectedFlower = useGardenStore((s) => s.setSelectedFlower);
  const selectedLantern = useGardenStore((s) => s.selectedLantern);
  const setSelectedLantern = useGardenStore((s) => s.setSelectedLantern);
  const quality = useMemo(() => getQualityPreset(qualityName), [qualityName]);
  const dirLightRef = useRef();
  const ambientRef = useRef();
  const hemiRef = useRef();
  const fogRef = useRef();
  const bgRef = useRef();
  const dirTargetObj = useMemo(() => new THREE.Object3D(), []);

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
      camera={{ position: [0, 1.0, -2.0], fov: 56, near: 0.12, far: 620 }}
      onPointerMissed={() => {
        // Guard so clicking a flower or lantern doesn't immediately get cleared on the same event tick
        if (window.__lastFlowerSelectAt && performance.now() - window.__lastFlowerSelectAt < 250) {
          return;
        }
        if (window.__lastLanternSelectAt && performance.now() - window.__lastLanternSelectAt < 250) {
          return;
        }
        if (selectedFlower) setSelectedFlower(null);
        if (selectedLantern) setSelectedLantern(null);
      }}
    >
      <color ref={bgRef} attach="background" args={[FOG_COLOR]} />
      <fogExp2 ref={fogRef} attach="fog" args={[FOG_COLOR, FOG_DENSITY]} />

      <primitive object={dirTargetObj} />
      <WindAndSunDriver
        dirLightRef={dirLightRef}
        ambientRef={ambientRef}
        hemiRef={hemiRef}
        fogRef={fogRef}
        bgRef={bgRef}
        targetObj={dirTargetObj}
        isNightMode={isNightMode}
      />

      {/* Dynamic lighting rig: golden-hour sun <-> silver-blue moon */}
      <ambientLight ref={ambientRef} intensity={0.42} color="#ffe3c2" />
      <hemisphereLight ref={hemiRef} args={['#a9c2e8', '#8a7a42', 0.72]} />
      <directionalLight
        ref={dirLightRef}
        position={[32, 13, 82]}
        intensity={1.85}
        color="#ffc282"
        castShadow={quality.shadows}
        shadow-mapSize={[quality.shadowMapSize, quality.shadowMapSize]}
        shadow-camera-near={1}
        shadow-camera-far={160}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-bias={-0.0005}
      />

      {/* World */}
      <GoldenSky />
      <Terrain receiveShadow={quality.shadows} />
      <InstancedGrass key={`grass-${quality.name}`} count={quality.grassCount} />
      <FoliageLeaves key={`foliage-${quality.name}`} count={quality.foliageCount} />

      {/* Three-tier flower LOD system */}
      <InstancedFlowers3D key={`f3d-${quality.name}`} perSpecies={quality.flowers3DPerSpecies} />
      <FlowerAtlasCards key={`atlas-${quality.name}`} count={quality.flowersAtlasCount} />
      <HorizonFlowerSprites key={`sprites-${quality.name}`} count={quality.horizonSpritesCount} />

      {/* Atmosphere */}
      <AtmosphereParticles
        key={`atmo-${quality.name}`}
        pollenCount={quality.pollenCount}
        petalCount={quality.petalsCount}
        lightShafts={quality.lightShafts}
      />

      {/* Fauna: butterflies and rabbits only */}
      <Butterflies key={`bfly-${quality.name}`} count={quality.butterflies} />
      <Rabbits key={`rab-${quality.name}`} count={quality.rabbits} />

      {/* Wish mode: girl watching the sky, fireworks, floating wish lanterns & "Happy New Year 2027 ; Aanya" */}
      <WishGirl />
      <Fireworks />
      <SkyLanterns />
      <FireflyWishText />

      {/* Camera */}
      <CameraController />

      {/* Post-processing: MSAA, DoF in golden-hour day mode only (keeps moon, stars, fireworks & wish text razor-sharp!), subtle bloom, soft vignette */}
      <EffectComposer multisampling={quality.msaa} enableNormalPass={false}>
        {quality.dof && !isNightMode && !isWishOpen && (
          <DepthOfField
            focusDistance={0.012}
            focalLength={0.025}
            bokehScale={1.6}
            height={480}
          />
        )}
        {quality.bloom && (
          <Bloom
            mipmapBlur
            luminanceThreshold={isNightMode ? 1.05 : 0.85}
            luminanceSmoothing={0.32}
            intensity={isNightMode ? 0.24 : 0.44}
          />
        )}
        <Vignette eskil={false} offset={0.28} darkness={0.32} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </Canvas>
  );
}
