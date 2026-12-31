import React, { Suspense, useMemo, useRef, useEffect } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { EffectComposer, Bloom, Vignette, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';

import { GoldenSky } from './GoldenSky';
import { Terrain } from './Terrain';
import { InstancedGrass } from './InstancedGrass';
import { FoliageLeaves } from './FoliageLeaves';
import { AtmosphereParticles } from './AtmosphereParticles';
import { MountainValleyZone } from './MountainValleyZone';
import { InstancedFlowers3D } from '../flowers/InstancedFlowers3D';
import { PhotoFlowers } from '../flowers/PhotoFlowers';
import { HorizonFlowerSprites } from '../flowers/HorizonFlowerSprites';
import { Bees } from '../creatures/Bees';
import { Butterflies } from '../creatures/Butterflies';
import { Rabbits } from '../creatures/Rabbits';
import { CliffLandscape } from '../cliff/CliffLandscape';
import { CliffBenchAndGirl } from '../cliff/CliffBenchAndGirl';
import { Fireworks } from './Fireworks';
import { SkyLanterns } from './SkyLanterns';
import { FireflyWishText } from './FireflyWishText';
import { CameraController } from '../camera/CameraController';
import {
  FOG_COLOR,
  FOG_COLOR_SUNSET,
  FOG_COLOR_NIGHT,
  FOG_DENSITY,
  FOG_DENSITY_VALLEY,
  FOG_DENSITY_NIGHT,
  SUN_OFFSET,
  CLIFF_HEIGHT,
  CLIFF_Z,
  getJourneyMixAtZ,
} from './PathCurve';
import { sharedWindUniforms } from '../shaders/windGLSL';
import { getQualityPreset, isMobileDevice } from '../config/qualityPresets';
import { useGardenStore } from '../state/useGardenStore';

const DAY_FOG = new THREE.Color(FOG_COLOR);
const SUNSET_FOG = new THREE.Color(FOG_COLOR_SUNSET);
const NIGHT_FOG = new THREE.Color(FOG_COLOR_NIGHT);

const DAY_AMBIENT = new THREE.Color('#ffe3c2');
const SUNSET_AMBIENT = new THREE.Color('#f0a292');
const NIGHT_AMBIENT = new THREE.Color('#7490c6');

const DAY_HEMI_SKY = new THREE.Color('#a9c2e8');
const SUNSET_HEMI_SKY = new THREE.Color('#b079a6');
const NIGHT_HEMI_SKY = new THREE.Color('#5273b5');

const DAY_HEMI_GROUND = new THREE.Color('#8a7a42');
const SUNSET_HEMI_GROUND = new THREE.Color('#4a343b');
const NIGHT_HEMI_GROUND = new THREE.Color('#1d2838');

const DAY_DIR = new THREE.Color('#ffc282');
const SUNSET_DIR = new THREE.Color('#ff8e66');
const NIGHT_DIR = new THREE.Color('#bdd4ff');

// Single continuous atmosphere & wind driver morphing Golden Hour -> Sunset Valley -> Moonlit Cliff!
function WorldDriver({ dirLightRef, ambientRef, hemiRef, fogRef, bgRef, targetObj, isNightMode }) {
  useEffect(() => {
    if (dirLightRef.current && targetObj) {
      dirLightRef.current.target = targetObj;
    }
  }, [dirLightRef, targetObj]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    sharedWindUniforms.uTime.value = state.clock.getElapsedTime();

    const cam = state.camera.position;
    const { valleyMix, sunsetMix, nightMix } = getJourneyMixAtZ(cam.z);

    // Respect manual Day/Night toggle in the Flower Garden (Zone 1), while smoothly forcing
    // rosy sunset in Valley (Zone 2) and starry moonlit night on the Cliff Overlook (Zone 3)!
    const gardenNight = isNightMode ? 1.0 : 0.0;
    const desiredNight = Math.max(nightMix, gardenNight * (1 - valleyMix));
    const desiredSunset = sunsetMix * (1 - desiredNight * 0.85);

    const k = Math.min(1, dt * 4.5);
    sharedWindUniforms.uSunsetMix.value = THREE.MathUtils.lerp(
      sharedWindUniforms.uSunsetMix.value,
      desiredSunset,
      k
    );
    sharedWindUniforms.uNightMix.value = THREE.MathUtils.lerp(
      sharedWindUniforms.uNightMix.value,
      desiredNight,
      k
    );

    const s = sharedWindUniforms.uSunsetMix.value;
    const n = sharedWindUniforms.uNightMix.value;

    sharedWindUniforms.uFogColor.value
      .copy(DAY_FOG)
      .lerp(SUNSET_FOG, s)
      .lerp(NIGHT_FOG, n);

    const baseDensity = THREE.MathUtils.lerp(FOG_DENSITY, FOG_DENSITY_VALLEY, s);
    sharedWindUniforms.uFogDensity.value = THREE.MathUtils.lerp(baseDensity, FOG_DENSITY_NIGHT, n);

    if (fogRef.current) {
      fogRef.current.color.copy(sharedWindUniforms.uFogColor.value);
      fogRef.current.density = sharedWindUniforms.uFogDensity.value;
    }
    if (bgRef.current) {
      bgRef.current.copy(sharedWindUniforms.uFogColor.value);
    }
    if (ambientRef.current) {
      ambientRef.current.color.copy(DAY_AMBIENT).lerp(SUNSET_AMBIENT, s).lerp(NIGHT_AMBIENT, n);
      ambientRef.current.intensity = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(0.42, 0.52, s),
        0.58,
        n
      );
    }
    if (hemiRef.current) {
      hemiRef.current.color.copy(DAY_HEMI_SKY).lerp(SUNSET_HEMI_SKY, s).lerp(NIGHT_HEMI_SKY, n);
      hemiRef.current.groundColor.copy(DAY_HEMI_GROUND).lerp(SUNSET_HEMI_GROUND, s).lerp(NIGHT_HEMI_GROUND, n);
      hemiRef.current.intensity = THREE.MathUtils.lerp(0.72, 0.64, n);
    }
    if (dirLightRef.current && targetObj) {
      dirLightRef.current.color.copy(DAY_DIR).lerp(SUNSET_DIR, s).lerp(NIGHT_DIR, n);
      dirLightRef.current.intensity = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(1.85, 1.65, s),
        1.35,
        n
      );
      dirLightRef.current.position.set(
        cam.x + SUN_OFFSET.x * 0.22,
        cam.y + SUN_OFFSET.y * 0.25,
        cam.z + SUN_OFFSET.z * 0.22
      );
      targetObj.position.set(cam.x, cam.y - 1.0, cam.z + 12);
      targetObj.updateMatrixWorld();
    }
  });
  return null;
}

export function GardenCanvas() {
  const qualityName = useGardenStore((s) => s.qualityName);
  const isNightMode = useGardenStore((s) => s.isNightMode);
  const activeScene = useGardenStore((s) => s.activeScene);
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
      camera={{ position: [0, 1.0, -2.0], fov: 56, near: 0.12, far: 720 }}
      onPointerMissed={() => {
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
      <WorldDriver
        dirLightRef={dirLightRef}
        ambientRef={ambientRef}
        hemiRef={hemiRef}
        fogRef={fogRef}
        bgRef={bgRef}
        targetObj={dirTargetObj}
        isNightMode={isNightMode}
      />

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

      {/* Continuous 3-zone sky dome (Golden Hour -> Sunset Valley -> Starry Moonlit Cliff) */}
      <GoldenSky />

      {/* Continuous 460m undulating terrain spanning Garden -> Valley -> Cliff Ridge */}
      <Terrain receiveShadow={quality.shadows} />

      {/* ZONE 1: Golden-Hour Enchanted Bloom Flower Garden (z = 0..250m) */}
      <InstancedGrass key={`grass-${quality.name}`} count={quality.grassCount} />
      <FoliageLeaves key={`foliage-${quality.name}`} count={quality.foliageCount} />
      <InstancedFlowers3D key={`f3d-${quality.name}`} perSpecies={quality.flowers3DPerSpecies} />
      <Suspense fallback={null}>
        <PhotoFlowers
          key={`photo-${quality.name}`}
          flowerCount={quality.photoFlowers}
          leafCount={quality.photoLeaves}
        />
      </Suspense>
      <HorizonFlowerSprites key={`sprites-${quality.name}`} count={quality.horizonSpritesCount} />
      <AtmosphereParticles
        key={`atmo-${quality.name}`}
        pollenCount={quality.pollenCount}
        petalCount={quality.petalsCount}
        lightShafts={quality.lightShafts}
      />
      <Bees key={`bees-${quality.name}`} count={quality.bees} />
      <Butterflies key={`bfly-${quality.name}`} count={quality.butterflies} />
      <Rabbits key={`rab-${quality.name}`} count={quality.rabbits} />

      {/* ZONE 2: Sunset Mountain Valley with painted cherry trees, lotus river, lanterns & butterflies (z = 116..268m) */}
      <Suspense fallback={null}>
        <MountainValleyZone />
      </Suspense>

      {/* ZONE 3: Cliffside Bench Overlook & Grand Finale Wish (z = 326m, elevated at y = 7.5m) */}
      <group position={[0, CLIFF_HEIGHT, CLIFF_Z - 2.8]} name="cliff-overlook-anchor">
        <CliffLandscape standalone={false} />
        <CliffBenchAndGirl />
      </group>

      {/* Finale Wish elements anchored right above the Cliffside Bench! */}
      <Fireworks />
      <SkyLanterns />
      <FireflyWishText />

      {/* Single continuous camera controller (scroll/swipe across ALL 326m with zero cuts!) */}
      <CameraController />

      {/* Crisp sky with subtle bloom (zero DoF blur so moon, stars, fireworks & wish text stay razor-sharp!) */}
      <EffectComposer multisampling={quality.msaa} enableNormalPass={false}>
        {quality.bloom && (
          <Bloom
            mipmapBlur
            luminanceThreshold={activeScene === 'cliff' ? 1.04 : 0.88}
            luminanceSmoothing={0.32}
            intensity={activeScene === 'cliff' ? 0.24 : 0.38}
          />
        )}
        <Vignette eskil={false} offset={0.28} darkness={0.32} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      </EffectComposer>
    </Canvas>
  );
}
