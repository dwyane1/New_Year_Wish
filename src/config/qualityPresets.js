export const QUALITY_PRESETS = {
  low: {
    name: 'low',
    label: 'Low',
    dpr: 1.0,
    grassCount: 52000,
    foliageCount: 4500,
    flowers3DPerSpecies: 200,
    flowersAtlasCount: 6500,
    horizonSpritesCount: 45000,
    pollenCount: 280,
    petalsCount: 45,
    shadows: false,
    shadowMapSize: 512,
    dof: false,
    bloom: true,
    msaa: 0,
    butterflies: 14,
    rabbits: 2,
    lightShafts: false,
  },
  medium: {
    name: 'medium',
    label: 'Medium',
    dpr: 1.35,
    grassCount: 75000,
    foliageCount: 7500,
    flowers3DPerSpecies: 300,
    flowersAtlasCount: 11000,
    horizonSpritesCount: 85000,
    pollenCount: 650,
    petalsCount: 95,
    shadows: true,
    shadowMapSize: 1024,
    dof: false,
    bloom: true,
    msaa: 2,
    butterflies: 24,
    rabbits: 3,
    lightShafts: true,
  },
  high: {
    name: 'high',
    label: 'High',
    dpr: 1.75,
    grassCount: 120000,
    foliageCount: 12000,
    flowers3DPerSpecies: 460,
    flowersAtlasCount: 18000,
    horizonSpritesCount: 160000,
    pollenCount: 1100,
    petalsCount: 150,
    shadows: true,
    shadowMapSize: 2048,
    dof: true,
    bloom: true,
    msaa: 4,
    butterflies: 34,
    rabbits: 4,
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

export function getInitialPathParam() {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const p = params.get('p');
  if (p === null) return null;
  const val = parseFloat(p);
  if (Number.isNaN(val)) return null;
  return Math.max(0, Math.min(1, val));
}
