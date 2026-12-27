import React from 'react';
import { GardenCanvas } from './world/GardenCanvas';
import { UIOverlay } from './ui/UIOverlay';

export default function App() {
  return (
    <main style={{ width: '100vw', height: '100dvh', minHeight: '100vh', position: 'relative', overflow: 'hidden' }}>
      <GardenCanvas />
      <UIOverlay />
    </main>
  );
}
