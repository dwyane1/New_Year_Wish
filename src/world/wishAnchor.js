import * as THREE from 'three';

// Shared stage coordinates set when "Open your wish" is pressed so the girl,
// camera framing, fireworks, and firefly "Happy New Year 2027" text align seamlessly.
export const wishStage = {
  ready: false,
  version: 0,
  startTime: 0,
  camPos: new THREE.Vector3(0, 1.15, 22),
  girlPos: new THREE.Vector3(0, 0, 26),
  forward: new THREE.Vector3(0, 0, 1),
  right: new THREE.Vector3(-1, 0, 0),
  lookTarget: new THREE.Vector3(0, 2.7, 32),
  flashColor: new THREE.Color('#ffd08a'),
  flashIntensity: 0,
};
