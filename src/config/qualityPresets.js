export const QUALITY_PRESETS = {
  low: {
    name: 'low',
    label: 'Low',
    dpr: 1.0,
    grassCount: 68000,
    foliageCount: 6000,
    flowers3DPerSpecies: 420,
    photoFlowers: 14000,
    photoLeaves: 7500,
    flowersAtlasCount: 6500,
    horizonSpritesCount: 65000,
    pollenCount: 360,
    petalsCount: 60,
    shadows: false,
    shadowMapSize: 512,
    dof: false,
    bloom: true,
    msaa: 0,
    bees: 10,
    butterflies: 18,
    rabbits: 5,
    lightShafts: false,
  },
  medium: {
    name: 'medium',
    label: 'Medium',
    dpr: 1.35,
    grassCount: 105000,
    foliageCount: 9500,
    flowers3DPerSpecies: 720,
    photoFlowers: 24000,
    photoLeaves: 13000,
    flowersAtlasCount: 11000,
    horizonSpritesCount: 120000,
    pollenCount: 780,
    petalsCount: 115,
    shadows: true,
    shadowMapSize: 1024,
    dof: false,
    bloom: true,
    msaa: 2,
    bees: 16,
    butterflies: 28,
    rabbits: 8,
    lightShafts: true,
  },
  high: {
    name: 'high',
    label: 'High',
    dpr: 1.75,
    grassCount: 165000,
    foliageCount: 15000,
    flowers3DPerSpecies: 1150,
    photoFlowers: 38000,
    photoLeaves: 20000,
    flowersAtlasCount: 18000,
    horizonSpritesCount: 220000,
    pollenCount: 1300,
    petalsCount: 180,
    shadows: true,
    shadowMapSize: 2048,
    dof: true,
    bloom: true,
    msaa: 4,
    bees: 24,
    butterflies: 38,
    rabbits: 12,
    lightShafts: true,
  },
};

export function isMobileDevice() {
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return (
    window.innerWidth < 768 ||
    (coarse && window.innerWidth < 1024) ||
    /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')
  );
}

export function getInitialQualityName() {
  if (typeof window === 'undefined') return 'high';
  const params = new URLSearchParams(window.location.search);
  const q = params.get('q')?.toLowerCase();
  if (q && QUALITY_PRESETS[q]) return q;
  // Auto-select smooth balanced preset on mobile phones while PC defaults to High
  return isMobileDevice() ? 'medium' : 'high';
}

export function getQualityPreset(name) {
  const key = name || getInitialQualityName();
  return QUALITY_PRESETS[key] || QUALITY_PRESETS.high;
}

export const VALLEY_QUALITY_PRESETS = {
  low: {
    name: 'low',
    label: 'Low',
    maxDpr: 0.9,
    msaa: 0,
    grass: 42_000,
    flowers: 16_000,
    blossomsPerTree: 500,
    pines: 1100,
    fireflies: 1800,
    petals: 800,
    lanterns: 180,
    butterflies: 65,
    pads: 1100,
    lotus: 320,
  },
  medium: {
    name: 'medium',
    label: 'Medium',
    maxDpr: 1.1,
    msaa: 0,
    grass: 78_000,
    flowers: 28_000,
    blossomsPerTree: 800,
    pines: 1800,
    fireflies: 2400,
    petals: 1200,
    lanterns: 260,
    butterflies: 95,
    pads: 1700,
    lotus: 460,
  },
  high: {
    name: 'high',
    label: 'High',
    maxDpr: 1.35,
    msaa: 2,
    grass: 125_000,
    flowers: 44_000,
    blossomsPerTree: 1150,
    pines: 2600,
    fireflies: 3400,
    petals: 1800,
    lanterns: 340,
    butterflies: 120,
    pads: 2300,
    lotus: 620,
  },
};

export function getValleyQualityPreset(name) {
  const key = name || getInitialQualityName();
  return VALLEY_QUALITY_PRESETS[key] || VALLEY_QUALITY_PRESETS.high;
}

export function getInitialSceneName() {
  if (typeof window === 'undefined') return 'garden';
  const params = new URLSearchParams(window.location.search);
  if (params.has('wish')) return 'cliff';
  const sc = (params.get('scene') || '').toLowerCase();
  if (sc === 'valley' || sc === 'cliff' || sc === 'garden') return sc;
  return 'garden';
}

export function getInitialPathParam() {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const p = params.get('p');
  if (p === null) return null;
  const val = parseFloat(p);
  if (Number.isNaN(val)) return null;
  return Math.max(0, Math.min(1, val));
}
