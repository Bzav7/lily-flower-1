import * as THREE from 'three';
import { createRng } from './prng';

export type LilyArchetype =
  | 'oriental'
  | 'stargazer'
  | 'trumpet'
  | 'martagon'
  | 'asiatic'
  | 'celestial';

export type LeafArrangement = 'spiral' | 'whorled' | 'tiered';

export type FormationStyle =
  | 'botanical-growth'
  | 'vortex-bloom'
  | 'constellation-coalesce';

export interface LilyPalette {
  throat: THREE.Color;
  petalPrimary: THREE.Color;
  petalSecondary: THREE.Color;
  petalEdge: THREE.Color;
  midribStripe: THREE.Color;
  spot: THREE.Color;
  filament: THREE.Color;
  anther: THREE.Color;
  stigma: THREE.Color;
  stemBase: THREE.Color;
  stemUpper: THREE.Color;
  leafBase: THREE.Color;
  leafMid: THREE.Color;
  leafTip: THREE.Color;
  aura: THREE.Color;
  backdropCenter: string;
  backdropEdge: string;
}

export interface LilyGenome {
  seed: number;
  archetype: LilyArchetype;
  formationStyle: FormationStyle;
  palette: LilyPalette;

  // Petal & bloom anatomy
  petalCount: number;
  petalLength: number;
  petalWidth: number;
  innerWidthRatio: number;
  widthPeakPos: number;
  tipSharpness: number;
  cupDepth: number;
  openness: number;
  recurve: number;
  tubeLength: number;
  ruffleAmplitude: number;
  ruffleFrequency: number;
  petalTwist: number;
  veinCount: number;
  veinProminence: number;
  edgeGlowBoost: number;
  midribStripeStrength: number;
  spotIntensity: number;
  spotReach: number;
  headTilt: number;
  headAzimuth: number;

  // Secondary buds
  secondaryBudCount: number;
  budOpenness: number;

  // Stamens & pistil
  stamenLength: number;
  stamenFlare: number;
  antherScale: number;
  pistilLength: number;
  pistilCurve: number;

  // Stem & leaves
  stemHeight: number;
  stemRadius: number;
  stemArchX: number;
  stemArchZ: number;
  leafCount: number;
  leafArrangement: LeafArrangement;
  leafLength: number;
  leafWidth: number;
  leafDroop: number;
  leafTwist: number;
  leafElevationStart: number;
  leafElevationEnd: number;

  // Glow, bloom post-processing & particle dynamics
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  glowIntensity: number;
  pollenGlow: number;
  particleSizeScale: number;
  driftIntensity: number;
  ambientMoteCount: number;
  orbitSpeed: number;
}

interface FloralColorPreset {
  throat: [number, number, number]; // HSL (h: 0-1, s: 0-1, l: 0-1)
  primary: [number, number, number];
  secondary: [number, number, number];
  edge: [number, number, number];
  midrib: [number, number, number];
  spot: [number, number, number];
  anther: [number, number, number];
  backdropHue: number;
  backdropSat: number;
  spotBias: number;
  stripeBias: number;
}

const FLORAL_PRESETS: readonly FloralColorPreset[] = [
  // Stargazer crimson-magenta with frost-white margins
  {
    throat: [0.27, 0.78, 0.44],
    primary: [0.92, 0.92, 0.44],
    secondary: [0.95, 0.84, 0.54],
    edge: [0.94, 0.36, 0.88],
    midrib: [0.9, 0.96, 0.42],
    spot: [0.96, 0.95, 0.26],
    anther: [0.06, 0.96, 0.52],
    backdropHue: 0.89,
    backdropSat: 0.42,
    spotBias: 0.88,
    stripeBias: 0.45,
  },
  // Moonlit alabaster pearl with cool ice-jade throat
  {
    throat: [0.38, 0.68, 0.46],
    primary: [0.56, 0.26, 0.74],
    secondary: [0.14, 0.2, 0.8],
    edge: [0.54, 0.42, 0.92],
    midrib: [0.43, 0.54, 0.64],
    spot: [0.11, 0.62, 0.54],
    anther: [0.1, 0.98, 0.56],
    backdropHue: 0.56,
    backdropSat: 0.42,
    spotBias: 0.25,
    stripeBias: 0.38,
  },
  // Tiger tangerine with blazing vermilion petals & dark crimson freckles
  {
    throat: [0.14, 0.96, 0.5],
    primary: [0.055, 0.96, 0.48],
    secondary: [0.085, 0.95, 0.54],
    edge: [0.11, 0.92, 0.68],
    midrib: [0.03, 0.98, 0.44],
    spot: [0.98, 0.94, 0.24],
    anther: [0.04, 0.98, 0.46],
    backdropHue: 0.04,
    backdropSat: 0.38,
    spotBias: 0.96,
    stripeBias: 0.38,
  },
  // Golden-Rayed (Lilium auratum): porcelain blade with blazing gold midrib
  {
    throat: [0.24, 0.82, 0.46],
    primary: [0.12, 0.22, 0.76],
    secondary: [0.13, 0.3, 0.74],
    edge: [0.14, 0.32, 0.9],
    midrib: [0.12, 0.98, 0.54],
    spot: [0.95, 0.92, 0.4],
    anther: [0.07, 0.96, 0.5],
    backdropHue: 0.58,
    backdropSat: 0.36,
    spotBias: 0.8,
    stripeBias: 0.98,
  },
  // Imperial orchid violet & glowing lilac
  {
    throat: [0.33, 0.8, 0.48],
    primary: [0.77, 0.84, 0.48],
    secondary: [0.83, 0.78, 0.58],
    edge: [0.8, 0.68, 0.84],
    midrib: [0.75, 0.94, 0.6],
    spot: [0.86, 0.92, 0.32],
    anther: [0.12, 0.98, 0.58],
    backdropHue: 0.75,
    backdropSat: 0.44,
    spotBias: 0.68,
    stripeBias: 0.58,
  },
  // Blush sakura rose & warm coral-pearl
  {
    throat: [0.19, 0.72, 0.5],
    primary: [0.95, 0.78, 0.58],
    secondary: [0.97, 0.68, 0.68],
    edge: [0.98, 0.46, 0.88],
    midrib: [0.93, 0.88, 0.52],
    spot: [0.94, 0.9, 0.36],
    anther: [0.09, 0.96, 0.54],
    backdropHue: 0.91,
    backdropSat: 0.34,
    spotBias: 0.55,
    stripeBias: 0.44,
  },
  // Bioluminescent abyssal cyan & electric sapphire
  {
    throat: [0.45, 0.94, 0.52],
    primary: [0.54, 0.92, 0.46],
    secondary: [0.6, 0.88, 0.56],
    edge: [0.5, 0.96, 0.78],
    midrib: [0.47, 0.98, 0.66],
    spot: [0.64, 0.94, 0.36],
    anther: [0.125, 0.98, 0.62],
    backdropHue: 0.58,
    backdropSat: 0.48,
    spotBias: 0.52,
    stripeBias: 0.82,
  },
  // Velvet burgundy & molten ember edges
  {
    throat: [0.13, 0.92, 0.46],
    primary: [0.97, 0.86, 0.36],
    secondary: [0.94, 0.82, 0.46],
    edge: [0.03, 0.96, 0.62],
    midrib: [0.07, 0.96, 0.52],
    spot: [0.96, 0.94, 0.22],
    anther: [0.1, 0.98, 0.56],
    backdropHue: 0.96,
    backdropSat: 0.4,
    spotBias: 0.56,
    stripeBias: 0.52,
  },
  // Sunlit Aurelian amber-gold
  {
    throat: [0.24, 0.86, 0.44],
    primary: [0.115, 0.96, 0.5],
    secondary: [0.105, 0.9, 0.6],
    edge: [0.135, 0.78, 0.82],
    midrib: [0.085, 0.98, 0.48],
    spot: [0.03, 0.94, 0.36],
    anther: [0.05, 0.98, 0.48],
    backdropHue: 0.6,
    backdropSat: 0.36,
    spotBias: 0.5,
    stripeBias: 0.64,
  },
  // Rare jade ghost & frosted seafoam
  {
    throat: [0.34, 0.88, 0.46],
    primary: [0.44, 0.72, 0.56],
    secondary: [0.47, 0.62, 0.68],
    edge: [0.48, 0.84, 0.84],
    midrib: [0.36, 0.92, 0.58],
    spot: [0.48, 0.86, 0.36],
    anther: [0.07, 0.98, 0.58],
    backdropHue: 0.5,
    backdropSat: 0.46,
    spotBias: 0.4,
    stripeBias: 0.7,
  },
  // Sunset coral & flamingo magenta
  {
    throat: [0.14, 0.96, 0.52],
    primary: [0.02, 0.94, 0.52],
    secondary: [0.96, 0.88, 0.56],
    edge: [0.93, 0.82, 0.78],
    midrib: [0.08, 0.98, 0.56],
    spot: [0.96, 0.94, 0.32],
    anther: [0.11, 0.98, 0.58],
    backdropHue: 0.85,
    backdropSat: 0.38,
    spotBias: 0.72,
    stripeBias: 0.6,
  },
  // Dawn opal: peach heart into moonlit lavender
  {
    throat: [0.095, 0.92, 0.54],
    primary: [0.045, 0.84, 0.6],
    secondary: [0.79, 0.68, 0.64],
    edge: [0.74, 0.64, 0.84],
    midrib: [0.09, 0.92, 0.62],
    spot: [0.89, 0.84, 0.42],
    anther: [0.08, 0.98, 0.56],
    backdropHue: 0.72,
    backdropSat: 0.4,
    spotBias: 0.46,
    stripeBias: 0.62,
  },
  // Electric fuchsia orchid
  {
    throat: [0.75, 0.88, 0.42],
    primary: [0.87, 0.95, 0.48],
    secondary: [0.91, 0.9, 0.58],
    edge: [0.9, 0.74, 0.84],
    midrib: [0.84, 0.98, 0.58],
    spot: [0.82, 0.96, 0.3],
    anther: [0.09, 0.98, 0.58],
    backdropHue: 0.78,
    backdropSat: 0.46,
    spotBias: 0.68,
    stripeBias: 0.74,
  },
  // Nocturnal cobalt indigo with gilded veins
  {
    throat: [0.14, 0.94, 0.5],
    primary: [0.64, 0.86, 0.46],
    secondary: [0.68, 0.82, 0.56],
    edge: [0.13, 0.94, 0.72],
    midrib: [0.125, 0.98, 0.6],
    spot: [0.12, 0.98, 0.54],
    anther: [0.12, 0.98, 0.6],
    backdropHue: 0.64,
    backdropSat: 0.48,
    spotBias: 0.6,
    stripeBias: 0.9,
  },
];

interface FoliagePreset {
  stemBase: [number, number, number];
  stemUpper: [number, number, number];
  leafBase: [number, number, number];
  leafMid: [number, number, number];
  leafTip: [number, number, number];
}

const FOLIAGE_PRESETS: readonly FoliagePreset[] = [
  // Deep botanical emerald
  {
    stemBase: [0.41, 0.62, 0.24],
    stemUpper: [0.39, 0.66, 0.38],
    leafBase: [0.42, 0.65, 0.28],
    leafMid: [0.39, 0.72, 0.42],
    leafTip: [0.34, 0.74, 0.58],
  },
  // Conservatory pine
  {
    stemBase: [0.44, 0.56, 0.22],
    stemUpper: [0.43, 0.58, 0.34],
    leafBase: [0.45, 0.58, 0.25],
    leafMid: [0.43, 0.62, 0.38],
    leafTip: [0.4, 0.64, 0.54],
  },
  // Luminous jade
  {
    stemBase: [0.46, 0.68, 0.26],
    stemUpper: [0.45, 0.74, 0.42],
    leafBase: [0.46, 0.68, 0.3],
    leafMid: [0.45, 0.76, 0.46],
    leafTip: [0.43, 0.82, 0.64],
  },
  // Celadon sage
  {
    stemBase: [0.43, 0.36, 0.28],
    stemUpper: [0.42, 0.38, 0.42],
    leafBase: [0.43, 0.36, 0.32],
    leafMid: [0.41, 0.42, 0.48],
    leafTip: [0.39, 0.48, 0.64],
  },
  // Young spring chartreuse
  {
    stemBase: [0.31, 0.62, 0.26],
    stemUpper: [0.29, 0.7, 0.42],
    leafBase: [0.32, 0.64, 0.3],
    leafMid: [0.28, 0.74, 0.48],
    leafTip: [0.24, 0.82, 0.64],
  },
  // Mossy olive
  {
    stemBase: [0.26, 0.48, 0.24],
    stemUpper: [0.25, 0.52, 0.36],
    leafBase: [0.27, 0.5, 0.28],
    leafMid: [0.24, 0.56, 0.42],
    leafTip: [0.21, 0.62, 0.56],
  },
  // Glaucous blue-spruce
  {
    stemBase: [0.51, 0.58, 0.24],
    stemUpper: [0.5, 0.62, 0.38],
    leafBase: [0.52, 0.56, 0.28],
    leafMid: [0.5, 0.64, 0.44],
    leafTip: [0.48, 0.72, 0.62],
  },
  // Silver eucalyptus
  {
    stemBase: [0.48, 0.32, 0.28],
    stemUpper: [0.47, 0.34, 0.42],
    leafBase: [0.48, 0.32, 0.34],
    leafMid: [0.47, 0.36, 0.5],
    leafTip: [0.46, 0.42, 0.68],
  },
  // Viridian rainforest
  {
    stemBase: [0.45, 0.74, 0.22],
    stemUpper: [0.44, 0.78, 0.36],
    leafBase: [0.45, 0.76, 0.26],
    leafMid: [0.44, 0.82, 0.42],
    leafTip: [0.41, 0.86, 0.58],
  },
  // Warm woodland fern
  {
    stemBase: [0.35, 0.56, 0.24],
    stemUpper: [0.33, 0.62, 0.38],
    leafBase: [0.36, 0.58, 0.28],
    leafMid: [0.33, 0.66, 0.44],
    leafTip: [0.29, 0.72, 0.6],
  },
];

function wrapHue(h: number): number {
  return ((h % 1) + 1) % 1;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function colorFromHSL(
  base: readonly [number, number, number],
  hueShift: number,
  satScale: number,
  lumOffset: number,
): THREE.Color {
  const c = new THREE.Color();
  c.setHSL(
    wrapHue(base[0] + hueShift),
    clamp(base[1] * satScale, 0.05, 0.98),
    clamp(base[2] + lumOffset, 0.14, 0.96),
  );
  return c;
}

function cssHsl(h: number, s: number, l: number): string {
  return `hsl(${Math.round(wrapHue(h) * 360)}, ${Math.round(clamp(s, 0, 1) * 100)}%, ${Math.round(clamp(l, 0, 1) * 100)}%)`;
}

export function createLilyGenome(seed: number): LilyGenome {
  const rng = createRng(seed);

  const archetypes: readonly LilyArchetype[] = [
    'oriental',
    'stargazer',
    'trumpet',
    'martagon',
    'asiatic',
    'celestial',
  ];
  const archetype = rng.pick(archetypes);

  const formationStyles: readonly FormationStyle[] = [
    'botanical-growth',
    'vortex-bloom',
    'constellation-coalesce',
  ];
  const formationStyle = rng.pick(formationStyles);

  // Pick floral & foliage presets and apply continuous seeded mutations
  const floral = rng.pick(FLORAL_PRESETS);
  const foliage = rng.pick(FOLIAGE_PRESETS);

  const hueShift = rng.range(-0.045, 0.045);
  const satScale = rng.range(0.86, 1.14);
  const lumOffset = rng.range(-0.02, 0.08);
  const foliageHueShift = rng.range(-0.035, 0.035);
  const foliageSatScale = rng.range(0.88, 1.18);
  const foliageLumOffset = rng.range(0.01, 0.09);

  const throat = colorFromHSL(floral.throat, hueShift * 0.5, satScale, lumOffset * 0.5);
  const petalPrimary = colorFromHSL(floral.primary, hueShift, satScale, lumOffset);
  const petalSecondary = colorFromHSL(floral.secondary, hueShift * 1.1, satScale, lumOffset);
  const petalEdge = colorFromHSL(floral.edge, hueShift * 0.85, satScale, lumOffset * 0.4);
  const midribStripe = colorFromHSL(floral.midrib, hueShift * 0.7, satScale * 1.05, lumOffset * 0.4);
  const spot = colorFromHSL(floral.spot, hueShift * 0.6, satScale, lumOffset * 0.3);
  const anther = colorFromHSL(floral.anther, rng.range(-0.03, 0.03), rng.range(0.92, 1.08), rng.range(-0.04, 0.06));

  // Filament blends throat & petal edge softly
  const filament = throat.clone().lerp(petalEdge, rng.range(0.28, 0.62));
  const stigma = throat.clone().lerp(petalPrimary, rng.range(0.35, 0.65));

  const stemBase = colorFromHSL(foliage.stemBase, foliageHueShift, foliageSatScale, foliageLumOffset);
  const stemUpper = colorFromHSL(foliage.stemUpper, foliageHueShift, foliageSatScale, foliageLumOffset);
  const leafBase = colorFromHSL(foliage.leafBase, foliageHueShift, foliageSatScale, foliageLumOffset);
  const leafMid = colorFromHSL(foliage.leafMid, foliageHueShift, foliageSatScale, foliageLumOffset);
  const leafTip = colorFromHSL(foliage.leafTip, foliageHueShift, foliageSatScale, foliageLumOffset);

  const aura = petalPrimary.clone().lerp(petalEdge, 0.45);
  const bgHue = wrapHue(floral.backdropHue + hueShift * 0.65);
  const bgSat = clamp(floral.backdropSat * rng.range(0.75, 1.15), 0.18, 0.5);
  const backdropCenter = cssHsl(bgHue, bgSat, rng.range(0.032, 0.05));
  const backdropEdge = cssHsl(wrapHue(bgHue + 0.03), bgSat * 0.85, rng.range(0.01, 0.02));

  // Petal count: mostly classic 6 (3 inner + 3 outer), occasional rare botanical variants
  let petalCount = 6;
  const countRoll = rng.next();
  if (countRoll > 0.9) {
    petalCount = 8; // rare double-whorl star lily
  } else if (countRoll < 0.07) {
    petalCount = 5; // rare pentamerous variant
  }

  // Archetype-guided botanical proportions with generous continuous variation
  let petalLength = rng.range(2.05, 2.75);
  let petalWidth = rng.range(0.66, 0.98);
  let openness = rng.range(0.58, 0.98);
  let recurve = rng.range(0.32, 0.96);
  let tubeLength = rng.range(0.14, 0.34);
  let ruffleAmplitude = rng.range(0.02, 0.12);
  let headTilt = rng.range(0.28, 0.95);
  let cupDepth = rng.range(0.14, 0.28);

  switch (archetype) {
    case 'oriental':
      petalLength = rng.range(2.25, 2.88);
      petalWidth = rng.range(0.78, 1.08);
      openness = rng.range(0.72, 1.04);
      recurve = rng.range(0.42, 0.88);
      ruffleAmplitude = rng.range(0.07, 0.16);
      headTilt = rng.range(0.38, 0.82);
      break;
    case 'stargazer':
      petalLength = rng.range(2.1, 2.7);
      petalWidth = rng.range(0.72, 1.02);
      openness = rng.range(0.78, 1.08);
      recurve = rng.range(0.26, 0.65);
      ruffleAmplitude = rng.range(0.05, 0.13);
      headTilt = rng.range(0.14, 0.45); // faces skyward!
      break;
    case 'trumpet':
      petalLength = rng.range(2.45, 3.05);
      petalWidth = rng.range(0.62, 0.88);
      openness = rng.range(0.38, 0.62); // deep regal chalice
      recurve = rng.range(0.24, 0.56);
      tubeLength = rng.range(0.3, 0.52);
      ruffleAmplitude = rng.range(0.015, 0.065);
      headTilt = rng.range(0.55, 1.08);
      cupDepth = rng.range(0.18, 0.32);
      break;
    case 'martagon':
      petalLength = rng.range(1.95, 2.55);
      petalWidth = rng.range(0.58, 0.84);
      openness = rng.range(0.78, 1.06);
      recurve = rng.range(1.05, 1.52); // Turk's-cap dramatic reflex
      ruffleAmplitude = rng.range(0.02, 0.08);
      headTilt = rng.range(0.88, 1.38); // nodding downward
      break;
    case 'asiatic':
      petalLength = rng.range(1.98, 2.62);
      petalWidth = rng.range(0.64, 0.92);
      openness = rng.range(0.66, 0.96);
      recurve = rng.range(0.18, 0.52);
      ruffleAmplitude = rng.range(0.01, 0.055);
      headTilt = rng.range(0.18, 0.58);
      break;
    case 'celestial':
      petalLength = rng.range(2.35, 2.98);
      petalWidth = rng.range(0.68, 1.02);
      openness = rng.range(0.68, 1.05);
      recurve = rng.range(0.45, 1.15);
      ruffleAmplitude = rng.range(0.06, 0.15);
      headTilt = rng.range(0.24, 0.78);
      break;
  }

  const leafArrangements: readonly LeafArrangement[] = ['spiral', 'whorled', 'tiered'];
  const leafArrangement =
    archetype === 'martagon' && rng.chance(0.65)
      ? 'whorled'
      : rng.pick(leafArrangements);

  const secondaryBudCount = rng.chance(0.22) ? 0 : rng.chance(0.58) ? 1 : 2;
  const spotIntensity = clamp(floral.spotBias * rng.range(0.35, 1.35), 0.0, 1.0);
  const midribStripeStrength = clamp(floral.stripeBias * rng.range(0.4, 1.25), 0.15, 1.0);

  const glowIntensity =
    archetype === 'celestial' ? rng.range(1.12, 1.38) : rng.range(0.92, 1.24);
  const bloomStrength =
    archetype === 'celestial' ? rng.range(0.56, 0.82) : rng.range(0.38, 0.68);

  const orbitDir = rng.chance(0.5) ? 1 : -1;

  return {
    seed,
    archetype,
    formationStyle,
    palette: {
      throat,
      petalPrimary,
      petalSecondary,
      petalEdge,
      midribStripe,
      spot,
      filament,
      anther,
      stigma,
      stemBase,
      stemUpper,
      leafBase,
      leafMid,
      leafTip,
      aura,
      backdropCenter,
      backdropEdge,
    },

    petalCount,
    petalLength,
    petalWidth,
    innerWidthRatio: rng.range(1.06, 1.24),
    widthPeakPos: rng.range(0.34, 0.54),
    tipSharpness: rng.range(0.68, 1.32),
    cupDepth,
    openness,
    recurve,
    tubeLength,
    ruffleAmplitude,
    ruffleFrequency: rng.range(3.5, 7.5),
    petalTwist: rng.range(-0.18, 0.18),
    veinCount: rng.int(7, 13),
    veinProminence: rng.range(0.55, 1.18),
    edgeGlowBoost: rng.range(1.15, 1.65),
    midribStripeStrength,
    spotIntensity,
    spotReach: rng.range(0.36, 0.68),
    headTilt,
    headAzimuth: rng.range(0, Math.PI * 2),

    secondaryBudCount,
    budOpenness: rng.range(0.06, 0.2),

    stamenLength: petalLength * rng.range(0.56, 0.82),
    stamenFlare: rng.range(0.28, 0.62),
    antherScale: rng.range(0.82, 1.32),
    pistilLength: petalLength * rng.range(0.66, 0.92),
    pistilCurve: rng.range(0.14, 0.36),

    stemHeight: rng.range(4.1, 4.95),
    stemRadius: rng.range(0.064, 0.095),
    stemArchX: rng.range(-0.55, 0.55),
    stemArchZ: rng.range(-0.45, 0.45),
    leafCount: rng.int(8, 17),
    leafArrangement,
    leafLength: rng.range(1.45, 2.45),
    leafWidth: rng.range(0.28, 0.52),
    leafDroop: rng.range(0.26, 0.92),
    leafTwist: rng.range(-0.45, 0.45),
    leafElevationStart: rng.range(0.16, 0.26),
    leafElevationEnd: rng.range(0.72, 0.84),

    bloomStrength,
    bloomRadius: rng.range(0.34, 0.58),
    bloomThreshold: rng.range(0.42, 0.64),
    glowIntensity,
    pollenGlow: rng.range(1.32, 1.82),
    particleSizeScale: rng.range(0.9, 1.18),
    driftIntensity: rng.range(0.65, 1.35),
    ambientMoteCount: rng.int(1400, 2400),
    orbitSpeed: orbitDir * rng.range(0.35, 0.62),
  };
}
