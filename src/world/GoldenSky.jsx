import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { SUN_DIRECTION } from './PathCurve';
import { safeColorGLSL, sharedWindUniforms } from '../shaders/windGLSL';

const skyVertexShader = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const skyFragmentShader = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uTime;
  uniform float uSunsetMix;
  uniform float uNightMix;
  varying vec3 vWorldDir;

  ${safeColorGLSL}

  vec3 toLinear(vec3 srgb) {
    return pow(max(srgb, vec3(0.0)), vec3(2.2));
  }

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.07 + vec2(13.1, 7.7);
      a *= 0.5;
    }
    return v;
  }

  vec3 starField(vec3 dir, float time) {
    float elev = clamp(dir.y, 0.0, 1.0);
    if (elev < 0.04) return vec3(0.0);

    vec2 suv = vec2(atan(dir.x, dir.z) * 0.15915 + 0.5, asin(clamp(dir.y, -1.0, 1.0)) * 0.31831 + 0.5);
    vec3 col = vec3(0.0);

    vec2 g1 = suv * vec2(320.0, 160.0);
    vec2 id1 = floor(g1);
    vec2 f1 = fract(g1) - 0.5;
    float r1 = hash(id1);
    if (r1 > 0.958) {
      vec2 off = vec2(hash(id1 + 17.3), hash(id1 + 41.7)) - 0.5;
      float d = length(f1 - off * 0.55);
      float twinkle = 0.62 + 0.38 * sin(time * (1.2 + r1 * 2.2) + r1 * 80.0);
      float star = smoothstep(0.11, 0.01, d) * twinkle;
      vec3 tint = mix(vec3(0.78, 0.86, 1.0), vec3(1.0, 0.93, 0.80), hash(id1 + 7.1));
      col += tint * star * (0.48 + 0.52 * hash(id1 + 91.2));
    }

    vec2 g2 = suv * vec2(140.0, 70.0);
    vec2 id2 = floor(g2);
    vec2 f2 = fract(g2) - 0.5;
    float r2 = hash(id2 + 53.0);
    if (r2 > 0.980) {
      vec2 off = vec2(hash(id2 + 12.1), hash(id2 + 28.9)) - 0.5;
      float d = length(f2 - off * 0.48);
      float twinkle = 0.72 + 0.28 * sin(time * 1.4 + r2 * 110.0);
      float star = smoothstep(0.095, 0.01, d) * twinkle;
      vec3 tint = mix(vec3(0.84, 0.92, 1.0), vec3(1.0, 0.95, 0.85), hash(id2 + 3.7));
      col += tint * star * 1.1;
    }

    return toLinear(col) * smoothstep(0.05, 0.24, elev);
  }

  void main() {
    float dirLen = max(length(vWorldDir), 0.0001);
    vec3 dir = vWorldDir / dirLen;
    vec3 sunDir = normalize(uSunDir);

    float elev = clamp(dir.y, 0.0, 1.0);
    float sunDot = clamp(dot(dir, sunDir), 0.0001, 1.0);

    vec2 dirXZ = vec2(dir.x, dir.z);
    vec2 sunXZ = vec2(sunDir.x, sunDir.z);
    float azimuthGlow = pow(
      clamp(dot(dirXZ / max(length(dirXZ), 0.0001), sunXZ / max(length(sunXZ), 0.0001)), 0.0001, 1.0),
      2.2
    );

    // ==================== ZONE 1: GOLDEN HOUR ====================
    vec3 dHorizon = toLinear(vec3(0.99, 0.72, 0.45));
    vec3 dLower   = toLinear(vec3(0.96, 0.58, 0.36));
    vec3 dMid     = toLinear(vec3(0.68, 0.61, 0.72));
    vec3 dUpper   = toLinear(vec3(0.36, 0.56, 0.80));
    vec3 dZenith  = toLinear(vec3(0.22, 0.39, 0.68));

    vec3 daySky = mix(dHorizon, dLower, smoothstep(0.0, 0.11, elev));
    daySky = mix(daySky, dMid, smoothstep(0.07, 0.24, elev));
    daySky = mix(daySky, dUpper, smoothstep(0.18, 0.44, elev));
    daySky = mix(daySky, dZenith, smoothstep(0.42, 0.92, elev));
    if (dir.y < 0.0) {
      daySky = mix(dHorizon, toLinear(vec3(0.84, 0.56, 0.34)), clamp(-dir.y * 5.0, 0.0, 1.0));
    }

    float broadGlow = pow(sunDot, 3.2) * 0.28 * (1.0 - elev * 0.45);
    float halo = pow(sunDot, 22.0) * 0.42;
    float corona = pow(sunDot, 110.0) * 0.45;
    float sunCore = smoothstep(0.9972, 0.9994, sunDot) * 1.15;
    float horizonBand = exp(-elev * 9.5) * (0.22 + 0.42 * azimuthGlow);

    daySky += toLinear(vec3(1.0, 0.78, 0.46)) * broadGlow;
    daySky += toLinear(vec3(1.0, 0.80, 0.52)) * horizonBand * 0.55;
    daySky += toLinear(vec3(1.0, 0.86, 0.60)) * halo;
    daySky += toLinear(vec3(1.0, 0.91, 0.70)) * corona;
    daySky += toLinear(vec3(1.0, 0.96, 0.84)) * sunCore;

    // ==================== ZONE 2: SUNSET MOUNTAIN VALLEY ====================
    vec3 sHorizon = toLinear(vec3(1.0, 0.62, 0.34));
    vec3 sLower   = toLinear(vec3(0.94, 0.42, 0.42));
    vec3 sMid     = toLinear(vec3(0.58, 0.32, 0.52));
    vec3 sZenith  = toLinear(vec3(0.24, 0.19, 0.42));

    vec3 sunsetSky = mix(sHorizon, sLower, smoothstep(0.0, 0.14, elev));
    sunsetSky = mix(sunsetSky, sMid, smoothstep(0.10, 0.32, elev));
    sunsetSky = mix(sunsetSky, sZenith, smoothstep(0.26, 0.85, elev));
    sunsetSky += toLinear(vec3(1.0, 0.74, 0.36)) * (pow(sunDot, 3.0) * 0.38 + pow(sunDot, 18.0) * 0.36);

    vec3 warmSky = mix(daySky, sunsetSky, uSunsetMix);

    // ==================== ZONE 3: MOONLIT NIGHT CLIFF ====================
    vec3 nHorizon = toLinear(vec3(0.17, 0.24, 0.42));
    vec3 nLower   = toLinear(vec3(0.11, 0.17, 0.35));
    vec3 nMid     = toLinear(vec3(0.06, 0.10, 0.25));
    vec3 nZenith  = toLinear(vec3(0.03, 0.05, 0.15));

    vec3 nightSky = mix(nHorizon, nLower, smoothstep(0.0, 0.14, elev));
    nightSky = mix(nightSky, nMid, smoothstep(0.10, 0.32, elev));
    nightSky = mix(nightSky, nZenith, smoothstep(0.28, 0.88, elev));
    if (dir.y < 0.0) {
      nightSky = mix(nHorizon, toLinear(vec3(0.08, 0.12, 0.24)), clamp(-dir.y * 5.0, 0.0, 1.0));
    }

    vec3 moonDir = normalize(uMoonDir);
    float moonDot = clamp(dot(dir, moonDir), 0.0001, 1.0);
    vec2 moonXZ = vec2(moonDir.x, moonDir.z);
    float moonAzimuth = pow(
      clamp(dot(dirXZ / max(length(dirXZ), 0.0001), moonXZ / max(length(moonXZ), 0.0001)), 0.0001, 1.0),
      2.2
    );

    float moonScatter = pow(moonDot, 4.0) * 0.16 * (1.0 - elev * 0.35);
    float moonHalo = pow(moonDot, 26.0) * 0.22 + pow(moonDot, 110.0) * 0.18;
    float nightBand = exp(-elev * 9.0) * (0.12 + 0.22 * moonAzimuth);

    nightSky += toLinear(vec3(0.56, 0.70, 0.98)) * moonScatter;
    nightSky += toLinear(vec3(0.62, 0.74, 0.96)) * nightBand * 0.30;
    nightSky += toLinear(vec3(0.76, 0.85, 1.0)) * moonHalo;

    float moonDisc = smoothstep(0.9964, 0.9970, moonDot);
    if (moonDisc > 0.001) {
      vec3 upRef = vec3(0.0, 1.0, 0.0);
      vec3 mRight = normalize(cross(upRef, moonDir));
      vec3 mUp = normalize(cross(moonDir, mRight));
      vec2 mUV = vec2(dot(dir - moonDir, mRight), dot(dir - moonDir, mUp)) * 14.0;
      float maria = fbm(mUV * 2.1 + vec2(4.2, 1.8));
      float craters = fbm(mUV * 5.0 + vec2(11.3, 6.4));
      float shade = 0.68 + maria * 0.26 + (craters - 0.5) * 0.18;
      float limb = smoothstep(0.9964, 0.9985, moonDot);
      vec3 moonCol = toLinear(vec3(0.90, 0.93, 0.99)) * shade * (0.78 + 0.28 * limb) * 0.88;
      nightSky = mix(nightSky, moonCol, moonDisc);
    }

    nightSky += starField(dir, uTime) * (1.0 - moonDisc);

    // Blend seamlessly across Golden Hour -> Sunset Valley -> Moonlit Cliff!
    vec3 sky = mix(warmSky, nightSky, uNightMix);

    if (dir.y > 0.03) {
      vec2 cloudUV = dir.xz / (dir.y + 0.24) * 1.1 + vec2(uTime * 0.0035, -uTime * 0.0018);
      float c = fbm(cloudUV * vec2(1.0, 1.8));
      float cloudMask = smoothstep(0.50, 0.78, c) * smoothstep(0.03, 0.20, dir.y) * smoothstep(0.92, 0.35, dir.y);

      vec3 dayCloud = mix(toLinear(vec3(0.99, 0.84, 0.72)), toLinear(vec3(1.0, 0.94, 0.80)), pow(sunDot, 2.5));
      vec3 sunsetCloud = mix(toLinear(vec3(0.95, 0.58, 0.52)), toLinear(vec3(1.0, 0.82, 0.52)), pow(sunDot, 2.2));
      vec3 nightCloud = mix(toLinear(vec3(0.14, 0.21, 0.38)), toLinear(vec3(0.46, 0.58, 0.82)), pow(moonDot, 3.0));
      vec3 cloudColor = mix(mix(dayCloud, sunsetCloud, uSunsetMix), nightCloud, uNightMix);
      sky = mix(sky, cloudColor, cloudMask * mix(0.34, 0.24, uNightMix));
    }

    float mist = exp(-abs(dir.y) * 18.0);
    vec3 mistCol = mix(
      mix(toLinear(vec3(0.94, 0.70, 0.49)), toLinear(vec3(0.86, 0.49, 0.48)), uSunsetMix),
      toLinear(vec3(0.16, 0.23, 0.42)),
      uNightMix
    );
    sky = mix(sky, mistCol, mist * mix(0.48, 0.54, uNightMix));

    sky = safeColor(sky, mix(dHorizon, nHorizon, uNightMix));
    gl_FragColor = vec4(sky, 1.0);
  }
`;

export function GoldenSky() {
  const meshRef = useRef();
  const moonTmpFwd = useMemo(() => new THREE.Vector3(), []);
  const moonTmpRight = useMemo(() => new THREE.Vector3(), []);
  const moonTmpTarget = useMemo(() => new THREE.Vector3(), []);

  const uniforms = useMemo(
    () => ({
      uSunDir: { value: SUN_DIRECTION.clone() },
      uMoonDir: { value: new THREE.Vector3(0.16, 0.24, 0.957).normalize() },
      uTime: sharedWindUniforms.uTime,
      uSunsetMix: sharedWindUniforms.uSunsetMix,
      uNightMix: sharedWindUniforms.uNightMix,
    }),
    []
  );

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    if (meshRef.current) {
      meshRef.current.position.copy(state.camera.position);
    }
    const aspect = state.size.height > 0 ? state.size.width / state.size.height : 16 / 9;
    if (aspect < 0.95) {
      state.camera.getWorldDirection(moonTmpFwd);
      moonTmpFwd.y = 0;
      if (moonTmpFwd.lengthSq() > 1e-4) moonTmpFwd.normalize();
      else moonTmpFwd.set(0, 0, 1);
      moonTmpRight.set(-moonTmpFwd.z, 0, moonTmpFwd.x).normalize();
      moonTmpTarget
        .copy(moonTmpFwd)
        .addScaledVector(moonTmpRight, -0.14)
        .setY(0.45)
        .normalize();
      uniforms.uMoonDir.value.lerp(moonTmpTarget, dt * 6).normalize();
    } else if (aspect < 1.35) {
      moonTmpTarget.set(0.11, 0.27, 0.956).normalize();
      uniforms.uMoonDir.value.lerp(moonTmpTarget, dt * 6).normalize();
    } else {
      moonTmpTarget.set(0.16, 0.24, 0.957).normalize();
      uniforms.uMoonDir.value.lerp(moonTmpTarget, dt * 6).normalize();
    }
  });

  return (
    <mesh ref={meshRef} frustumCulled={false} renderOrder={-10} name="golden-sky">
      <sphereGeometry args={[520, 48, 32]} />
      <shaderMaterial
        vertexShader={skyVertexShader}
        fragmentShader={skyFragmentShader}
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
        fog={false}
      />
    </mesh>
  );
}
