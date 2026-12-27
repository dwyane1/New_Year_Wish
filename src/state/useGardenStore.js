import { create } from 'zustand';
import { getInitialQualityName } from '../config/qualityPresets';

function getInitialNightMode() {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const mode = (params.get('mode') || '').toLowerCase();
  return mode === 'night' || params.has('wish');
}

function getInitialWishOpen() {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.has('wish');
}

export const useGardenStore = create((set) => ({
  qualityName: getInitialQualityName(),
  setQualityName: (qualityName) => set({ qualityName }),

  isNightMode: getInitialNightMode(),
  toggleNightMode: () => set((state) => ({ isNightMode: !state.isNightMode })),
  setNightMode: (isNightMode) => set({ isNightMode }),

  isWishOpen: getInitialWishOpen(),
  prevNightBeforeWish: false,
  openWish: () =>
    set((state) => ({
      isWishOpen: true,
      prevNightBeforeWish: state.isNightMode,
      isNightMode: true,
      selectedFlower: null,
      hasInteracted: true,
    })),
  closeWish: () =>
    set((state) => ({
      isWishOpen: false,
      isNightMode: state.prevNightBeforeWish,
      selectedLantern: null,
      hoveredLantern: null,
    })),
  toggleWish: () =>
    set((state) =>
      state.isWishOpen
        ? {
            isWishOpen: false,
            isNightMode: state.prevNightBeforeWish,
            selectedLantern: null,
            hoveredLantern: null,
          }
        : {
            isWishOpen: true,
            prevNightBeforeWish: state.isNightMode,
            isNightMode: true,
            selectedFlower: null,
            selectedLantern: null,
            hasInteracted: true,
          }
    ),

  audioEnabled: false,
  toggleAudio: () => set((state) => ({ audioEnabled: !state.audioEnabled })),

  selectedFlower: null,
  setSelectedFlower: (flower) => set({ selectedFlower: flower, selectedLantern: null }),

  hoveredFlower: null,
  setHoveredFlower: (flower) => set({ hoveredFlower: flower }),

  selectedLantern: null,
  setSelectedLantern: (lantern) => set({ selectedLantern: lantern, selectedFlower: null }),

  hoveredLantern: null,
  setHoveredLantern: (lantern) => set({ hoveredLantern: lantern }),

  cameraProgress: 0.0,
  setCameraProgress: (cameraProgress) => set({ cameraProgress }),

  isIntroDone: false,
  setIntroDone: (isIntroDone) => set({ isIntroDone }),

  hasInteracted: false,
  markInteracted: () => set({ hasInteracted: true }),
}));
