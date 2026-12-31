import { create } from 'zustand';
import { getInitialQualityName, getInitialSceneName } from '../config/qualityPresets';
import { ZONE_PROGRESS } from '../world/PathCurve';

function getInitialWishOpen() {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).has('wish');
}

function getInitialNightMode() {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const mode = (params.get('mode') || '').toLowerCase();
  return mode === 'night' || params.has('wish') || getInitialSceneName() === 'cliff';
}

export const useGardenStore = create((set, get) => ({
  // Continuous 3-zone path inside ONE WebGL world: 'garden' | 'valley' | 'cliff'
  activeScene: getInitialSceneName(),
  pendingTargetProgress: null,
  jumpId: 0,

  // Smoothly glide camera along the continuous 330m path (ZERO cuts, ZERO blank screen!)
  goToScene: (targetScene, opts = {}) => {
    const targetP = ZONE_PROGRESS[targetScene] ?? 0;
    set((state) => ({
      activeScene: targetScene,
      pendingTargetProgress: targetP,
      jumpId: state.jumpId + 1,
      selectedFlower: null,
      hoveredFlower: null,
      selectedLantern: null,
      hoveredLantern: null,
      isWishOpen: targetScene === 'cliff' ? Boolean(opts.openWish) : false,
    }));
  },

  setActiveSceneSilent: (activeScene) => {
    if (get().activeScene !== activeScene) {
      set({ activeScene });
    }
  },

  clearPendingJump: () => set({ pendingTargetProgress: null }),

  qualityName: getInitialQualityName(),
  setQualityName: (qualityName) => set({ qualityName }),

  // User override for day/night in Zone 1 (Flower Garden); Zone 2 blends to sunset & Zone 3 to moonlit night!
  isNightMode: getInitialNightMode(),
  toggleNightMode: () => set((state) => ({ isNightMode: !state.isNightMode })),
  setNightMode: (isNightMode) => set({ isNightMode }),

  isWishOpen: getInitialWishOpen(),
  openWish: () => {
    const st = get();
    if (st.activeScene !== 'cliff') {
      st.goToScene('cliff', { openWish: true });
      return;
    }
    set({
      isWishOpen: true,
      selectedFlower: null,
      hasInteracted: true,
    });
  },
  closeWish: () =>
    set({
      isWishOpen: false,
      selectedLantern: null,
      hoveredLantern: null,
    }),
  toggleWish: () => {
    const st = get();
    if (st.activeScene !== 'cliff') {
      st.goToScene('cliff', { openWish: true });
      return;
    }
    if (st.isWishOpen) st.closeWish();
    else st.openWish();
  },

  // Music autoplays on open with zero woosh/noise
  audioEnabled: true,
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
