import React from 'react';
import { GardenCanvas } from './world/GardenCanvas';
import { UIOverlay } from './ui/UIOverlay';

// ONE continuous, seamless 3D WebGL world:
//   Garden (z = 0..120m)  -->  Sunset Mountain Valley (z = 120..264m)  -->  Cliffside Bench & Wish (z = 326m)
// ZERO separate canvases, ZERO unmounts, ZERO crossfade curtains, ZERO blank screens!
export default function App() {
  return (
    <main
      style={{
        width: '100vw',
        height: '100dvh',
        minHeight: '100vh',
        position: 'relative',
        overflow: 'hidden',
        background: '#1b2440',
      }}
    >
      <GardenCanvas />
      <UIOverlay />
    </main>
  );
}
