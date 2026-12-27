import React, { useMemo } from 'react';
import * as THREE from 'three';
import { getTerrainHeight, getDistanceToPath, PATH_LENGTH_Z } from './PathCurve';
import { fbm2D, sanitizeNormals } from './mathUtils';

export function Terrain({ receiveShadow = true }) {
  const { geometry, material } = useMemo(() => {
    const size = 620;
    const segments = 140;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    // Rich sunlit meadow greens (never dark black soil!)
    const deepGrass = new THREE.Color('#3e6424');
    const lushMeadow = new THREE.Color('#547e2f');
    const warmSunlit = new THREE.Color('#739438');
    const cloverPath = new THREE.Color('#807a42');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i) + PATH_LENGTH_Z * 0.5 + 40;
      pos.setZ(i, z);

      const h = getTerrainHeight(x, z);
      pos.setY(i, h);

      const n = fbm2D(x * 0.05, z * 0.05, 3);
      tmp.copy(deepGrass).lerp(lushMeadow, Math.min(1, Math.max(0, n * 1.25)));
      if (n > 0.54) {
        tmp.lerp(warmSunlit, (n - 0.54) * 1.75);
      }

      // Very subtle warm mossy ribbon right along the walk path
      if (z > -8 && z < PATH_LENGTH_Z + 8 && Math.abs(x) < 10) {
        const dPath = getDistanceToPath(x, z);
        if (dPath < 0.78) {
          const factor = 1 - Math.max(0, Math.min(1, dPath / 0.78));
          const smooth = factor * factor * (3 - 2 * factor);
          tmp.lerp(cloverPath, smooth * 0.52);
        }
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    sanitizeNormals(geo, 0, 1, 0);

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
    });

    return { geometry: geo, material: mat };
  }, []);

  return (
    <mesh
      geometry={geometry}
      material={material}
      receiveShadow={receiveShadow}
      name="garden-terrain"
    />
  );
}
