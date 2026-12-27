import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { wishStage } from './wishAnchor';
import { useGardenStore } from '../state/useGardenStore';
import { getTerrainHeight } from './PathCurve';
import { createRNG } from './mathUtils';
import { getWindJS } from '../shaders/windGLSL';

const LANTERN_WISHES = [
  {
    title: 'Endless Joy',
    message: 'May 2027 fill every single morning with unexpected smiles, gentle peace, and joy that lingers long after the sun sets.',
  },
  {
    title: 'Always Smile',
    message: 'Your smile turns quiet days into golden memories. Never let the world dim how brightly you glow, Aanya.',
  },
  {
    title: 'Big Dreams',
    message: 'Chase every dream written softly in your heart—may 2027 open doors even wider than you imagined.',
  },
  {
    title: 'Bright Days',
    message: 'Here is to clear blue skies, warm coffee, kind hearts, and days that feel light, effortless, and golden.',
  },
  {
    title: 'Peace & Love',
    message: 'May your year be wrapped in calm evenings, honest laughter, and people who treasure you deeply.',
  },
  {
    title: 'Magic Ahead',
    message: 'Just like these lanterns rising into the stars, may tiny miracles find their way to you all through 2027.',
  },
  {
    title: 'Warm Wishes',
    message: 'Sending you warmth on chilly nights, strength on busy days, and comfort in every new chapter ahead.',
  },
  {
    title: 'Shine Bright',
    message: 'You bring soft magic wherever you walk. Keep shining in your own quiet, unforgettable way.',
  },
  {
    title: 'New Beginnings',
    message: 'Leave every heavy thought behind in 2026—step into 2027 with a light heart and fearless hope.',
  },
  {
    title: 'Pure Happiness',
    message: 'May little everyday moments—music, flowers, starlight, and laughter—make your year overflow with happiness.',
  },
  {
    title: 'Love & Laughter',
    message: 'Wishing you endless conversations that make you laugh until your cheeks hurt and hugs that feel like home.',
  },
  {
    title: 'Stay Golden',
    message: 'Stay gentle, stay curious, stay wonderfully you—may golden-hour magic follow you everywhere.',
  },
  {
    title: 'Sweet Memories',
    message: 'May 2027 give you a hundred stories worth retelling and quiet moments you will cherish forever.',
  },
  {
    title: 'Hope & Light',
    message: 'Even on cloudy evenings, remember there is always moonlight waiting just behind the horizon for you.',
  },
  {
    title: 'Keep Blooming',
    message: 'Like every flower in this garden, may you grow gracefully at your own pace and bloom brighter than ever.',
  },
  {
    title: 'Happy 2027',
    message: 'Happy New Year 2027, Aanya—may this whole year feel like walking through a garden made just for you.',
  },
];

const LANTERN_COUNT = 16;

// Paint a warm glowing translucent rice-paper lantern texture with a crisp handwritten wish
function createLanternTexture(wishText) {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 512;
  const ctx = cv.getContext('2d');

  // Warm vertical lantern paper gradient (deep peach-amber top -> bright honey-gold flame near bottom)
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#c86b3a');
  grad.addColorStop(0.28, '#e8954d');
  grad.addColorStop(0.68, '#ffcb74');
  grad.addColorStop(0.92, '#ffeaa8');
  grad.addColorStop(1.0, '#fff4cf');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle horizontal rice-paper ribs
  ctx.strokeStyle = 'rgba(130, 62, 22, 0.2)';
  ctx.lineWidth = 3;
  for (let y = 76; y < 480; y += 84) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Soft vertical bamboo panel seams
  ctx.strokeStyle = 'rgba(140, 72, 28, 0.14)';
  ctx.lineWidth = 2;
  [128, 256, 384].forEach((x) => {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  });

  // Paint the handwritten wish on the front AND back panels so it reads clearly from camera angle!
  const drawWish = (cx) => {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Subtle delicate decorative ornament line above & below
    ctx.strokeStyle = 'rgba(92, 38, 12, 0.42)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - 58, 210);
    ctx.lineTo(cx + 58, 210);
    ctx.moveTo(cx - 58, 304);
    ctx.lineTo(cx + 58, 304);
    ctx.stroke();

    // Small golden star dot above text
    ctx.fillStyle = 'rgba(92, 38, 12, 0.65)';
    ctx.beginPath();
    ctx.arc(cx, 194, 4, 0, Math.PI * 2);
    ctx.fill();

    // Split 2-word wishes onto 2 crisp lines so they stay large & readable on the lantern face
    const parts = wishText.split(' ');
    ctx.fillStyle = '#4a1d0a';
    ctx.font = 'italic 600 40px "Cormorant Garamond", Georgia, serif';
    if (parts.length === 2) {
      ctx.fillText(parts[0], cx, 240);
      ctx.fillText(parts[1], cx, 280);
    } else if (parts.length >= 3) {
      ctx.fillText(`${parts[0]} ${parts[1]}`, cx, 240);
      ctx.fillText(parts.slice(2).join(' '), cx, 280);
    } else {
      ctx.fillText(wishText, cx, 258);
    }
    ctx.restore();
  };

  // On LatheGeometry UV wrap, u=0.5 (x=256) and u=0/1 face outward opposite directions
  drawWish(256);
  drawWish(0);
  drawWish(512);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function SkyLanterns() {
  const isWishOpen = useGardenStore((s) => s.isWishOpen);
  const setSelectedLantern = useGardenStore((s) => s.setSelectedLantern);
  const setHoveredLantern = useGardenStore((s) => s.setHoveredLantern);
  const hoveredLantern = useGardenStore((s) => s.hoveredLantern);
  const selectedLantern = useGardenStore((s) => s.selectedLantern);
  const groupRef = useRef();
  const fadeRef = useRef(0);
  const placedVersionRef = useRef(-1);

  const { lanternGeo, rimGeo, flameGeo, haloMat, rimMat, flameMat, lanterns } = useMemo(() => {
    const rng = createRNG(2028);

    // Classic rounded floating paper sky lantern silhouette
    const pts = [
      new THREE.Vector2(0.14, 0.0),
      new THREE.Vector2(0.19, 0.10),
      new THREE.Vector2(0.25, 0.28),
      new THREE.Vector2(0.275, 0.48),
      new THREE.Vector2(0.26, 0.66),
      new THREE.Vector2(0.20, 0.78),
      new THREE.Vector2(0.10, 0.84),
      new THREE.Vector2(0.01, 0.85),
    ];
    const lGeo = new THREE.LatheGeometry(pts, 24);
    lGeo.computeVertexNormals();

    const rGeo = new THREE.TorusGeometry(0.145, 0.012, 8, 20);
    rGeo.rotateX(Math.PI / 2);

    const fGeo = new THREE.SphereGeometry(0.055, 10, 8);
    fGeo.scale(1, 1.45, 1);

    const rMat = new THREE.MeshBasicMaterial({
      color: '#5a2d14',
      transparent: true,
      opacity: 0,
    });

    const fMat = new THREE.MeshBasicMaterial({
      color: '#fff1bf',
      transparent: true,
      opacity: 0,
    });

    // Subtle soft warm amber aura sprite around each floating lantern
    const hCanvas = document.createElement('canvas');
    hCanvas.width = 64;
    hCanvas.height = 64;
    const hctx = hCanvas.getContext('2d');
    const hGrad = hctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    hGrad.addColorStop(0, 'rgba(255, 200, 110, 0.65)');
    hGrad.addColorStop(0.45, 'rgba(255, 148, 72, 0.22)');
    hGrad.addColorStop(1, 'rgba(255, 120, 48, 0.0)');
    hctx.fillStyle = hGrad;
    hctx.fillRect(0, 0, 64, 64);
    const hTex = new THREE.CanvasTexture(hCanvas);

    const hMat = new THREE.SpriteMaterial({
      map: hTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0,
    });

    const list = LANTERN_WISHES.slice(0, LANTERN_COUNT).map((item, i) => {
      const tex = createLanternTexture(item.title);
      const paperMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      });

      // Curated hero positions spread gracefully apart so every wish reads cleanly with zero stacking!
      const HERO_SLOTS = [
        { right: -3.2, depth: 7.0, y: 2.0, scale: 1.15 },   // Endless Joy
        { right: -5.4, depth: 9.8, y: 3.4, scale: 1.05 },   // Always Smile
        { right: -7.1, depth: 12.2, y: 1.5, scale: 0.96 },  // Big Dreams
        { right: 3.3, depth: 7.2, y: 2.1, scale: 1.15 },    // Bright Days
        { right: 5.5, depth: 9.6, y: 3.6, scale: 1.06 },    // Peace & Love
        { right: 7.3, depth: 12.0, y: 1.6, scale: 0.96 },   // Magic Ahead
      ];

      const isHero = i < HERO_SLOTS.length;
      const slot = isHero ? HERO_SLOTS[i] : null;
      const side = i % 2 === 0 ? -1 : 1;
      const rightOff = isHero ? slot.right : side * (3.6 + rng() * 14.5);
      const depth = isHero ? slot.depth : 14.5 + rng() * 22.0;
      const startY = isHero ? slot.y : 0.8 + rng() * 7.8;

      return {
        id: `lantern-${i}`,
        title: item.title,
        message: item.message,
        paperMat,
        rightOff,
        depth,
        y: startY,
        baseY: startY,
        maxH: isHero ? 9.4 : 13.8,
        riseSpeed: isHero ? 0.2 + (i % 3) * 0.06 : 0.28 + rng() * 0.24,
        scale: isHero ? slot.scale : 0.68 + rng() * 0.36,
        phase: rng() * 6.283,
        isHero,
      };
    });

    return {
      lanternGeo: lGeo,
      rimGeo: rGeo,
      flameGeo: fGeo,
      haloMat: hMat,
      rimMat: rMat,
      flameMat: fMat,
      lanterns: list,
    };
  }, []);

  const meshRefs = useRef([]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.getElapsedTime();

    const target = isWishOpen && wishStage.ready ? 1 : 0;
    fadeRef.current = THREE.MathUtils.lerp(fadeRef.current, target, dt * 2.2);
    const op = fadeRef.current;

    if (!groupRef.current) return;
    groupRef.current.visible = op > 0.01;
    if (!groupRef.current.visible) return;

    // Reset lantern heights gently whenever Wish Mode opens at a new spot
    if (placedVersionRef.current !== wishStage.version) {
      placedVersionRef.current = wishStage.version;
      lanterns.forEach((l) => {
        l.y = l.baseY;
      });
    }

    rimMat.opacity = op * 0.85;
    flameMat.opacity = op * 0.92;
    haloMat.opacity = op * 0.58;

    const cam = wishStage.camPos;
    const fwd = wishStage.forward;
    const right = wishStage.right;

    // Orient lantern front panel cleanly toward the camera so wishes are always legible
    const yawBase = Math.atan2(-fwd.x, -fwd.z) + Math.PI;

    // Pull lanterns slightly closer horizontally on portrait mobile screens so wishes remain inside the frame
    const aspect = state.size.height > 0 ? state.size.width / state.size.height : 16 / 9;
    const spreadScale = aspect < 0.92 ? 0.56 : aspect < 1.35 ? 0.78 : 1.0;

    for (let i = 0; i < lanterns.length; i++) {
      const l = lanterns[i];
      const obj = meshRefs.current[i];
      if (!obj) continue;

      l.y += l.riseSpeed * dt;
      if (l.y > l.maxH) {
        l.y = 0.55;
      }

      const lx = cam.x + fwd.x * l.depth + right.x * (l.rightOff * spreadScale);
      const lz = cam.z + fwd.z * l.depth + right.z * (l.rightOff * spreadScale);
      const ground = getTerrainHeight(lx, lz);
      const wind = getWindJS(lx, lz, t * 0.65 + l.phase, 0.45);

      const swayR = Math.sin(t * 0.55 + l.phase) * 0.22 + wind.x * 0.8;
      obj.position.set(
        lx + right.x * swayR,
        ground + l.y,
        lz + right.z * swayR
      );
      obj.rotation.set(
        Math.sin(t * 0.8 + l.phase) * 0.05,
        yawBase + Math.sin(t * 0.42 + l.phase) * 0.14,
        Math.cos(t * 0.72 + l.phase) * 0.06
      );
      const isHighlighted = hoveredLantern?.id === l.id || selectedLantern?.id === l.id;
      const targetScale = l.scale * (isHighlighted ? 1.12 : 1.0);
      obj.scale.setScalar(THREE.MathUtils.lerp(obj.scale.x, targetScale, dt * 8));

      // Gentle vertical fade near bottom launch & high ceiling so recycling is invisible
      const env = Math.min(1, (l.y - 0.55) / 0.8) * Math.min(1, (l.maxH - l.y) / 1.4);
      l.paperMat.opacity = Math.max(0, env) * op * (isHighlighted ? 1.0 : 0.96);
    }
  });

  const handleSelectLantern = (e, l) => {
    e.stopPropagation();
    window.__lastLanternSelectAt = performance.now();
    setSelectedLantern({ id: l.id, title: l.title, message: l.message });
  };

  const handleHoverLantern = (e, l) => {
    e.stopPropagation();
    setHoveredLantern({ id: l.id, title: l.title });
    if (typeof document !== 'undefined') document.body.style.cursor = 'pointer';
  };

  const handleHoverOut = () => {
    setHoveredLantern(null);
    if (typeof document !== 'undefined') document.body.style.cursor = 'default';
  };

  return (
    <group ref={groupRef} visible={false} name="sky-lanterns">
      {lanterns.map((l, i) => (
        <group
          key={l.id}
          ref={(el) => {
            meshRefs.current[i] = el;
          }}
        >
          {/* Rice-paper glowing lantern body with handwritten wish */}
          <mesh
            geometry={lanternGeo}
            material={l.paperMat}
            renderOrder={3}
            onPointerDown={(e) => handleSelectLantern(e, l)}
            onClick={(e) => handleSelectLantern(e, l)}
            onPointerMove={(e) => handleHoverLantern(e, l)}
            onPointerOut={handleHoverOut}
          />
          {/* Generous invisible hit sphere so clicking floating lanterns is effortless */}
          <mesh
            position={[0, 0.42, 0]}
            onPointerDown={(e) => handleSelectLantern(e, l)}
            onClick={(e) => handleSelectLantern(e, l)}
            onPointerMove={(e) => handleHoverLantern(e, l)}
            onPointerOut={handleHoverOut}
          >
            <sphereGeometry args={[0.46, 8, 8]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
          {/* Bottom bamboo ring */}
          <mesh geometry={rimGeo} material={rimMat} position={[0, 0.02, 0]} />
          {/* Inner candle flame */}
          <mesh geometry={flameGeo} material={flameMat} position={[0, 0.11, 0]} />
          {/* Soft warm halo */}
          <sprite material={haloMat} position={[0, 0.36, 0]} scale={[1.35, 1.45, 1]} />
        </group>
      ))}
    </group>
  );
}
