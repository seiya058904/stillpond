// What each optional species looks like, seen from above. This module holds data
// only: `species-renderer.ts` turns it into geometry through the shared swimming
// functions in `fish-spine.ts`, and the settings list draws its icons from it.
//
// Lengths are fractions of body length, measured back from the snout (`t`) and
// out from the spine (`across`). Colors are final on-screen values, 0-255: the
// pond composites vertex colors without re-encoding them.

import type { SmallSpeciesId, SpineSpeciesId } from "./settings/species";

export type Rgb = readonly [number, number, number];
export type Vertex = readonly [number, number];

/** One layer of a caudal fin. `right` defaults to `left`, mirrored. */
export interface MembraneArt {
  left: readonly Vertex[];
  right?: readonly Vertex[];
  root: Rgb;
  tip: Rgb;
  rightRoot?: Rgb;
  rightTip?: Rgb;
  /** Only the outer layer needs a shadow. */
  shadow?: boolean;
}
/** A streak in the fin; `side` keeps it on one lobe of an unequal tail. */
export interface RayArt { from: Vertex; to: Vertex; side?: "left" | "right" }
export interface TailArt {
  layers: readonly MembraneArt[];
  rays: readonly RayArt[];
  rayTone: Rgb;
  /** Scales the shared tail flex; the anchor and clocks stay the same for every fish. */
  flex: number;
  /** How far the koi's traveling wave carries through a long fin, as added flex. */
  wave: number;
}
/** A fin sweeping rigidly around its root; `contour` is [along the fin, across it]. */
export interface FinArt {
  contour: readonly Vertex[];
  t: number;
  /** Fraction of the body's half-width at `t` where the fin leaves the body. */
  inset: number;
  reach: number;
  rest: number;
  spread: number;
  scull: number;
  tone: Rgb;
  /** Optional translucent tip color interpolated along the fin length. */
  tipTone?: Rgb;
  /** Optional crisp leading-edge tint for outer fin margin shading. */
  leadingTone?: Rgb;
  /** A pale leading edge, drawn between two contour points. */
  edge?: { from: number; to: number; tone: Rgb };
}
/** A fin or flap standing on the back; every vertex follows the bending spine. */
export interface RidgeArt {
  contour: readonly Vertex[];
  tone: Rgb;
  /** Optional crest color interpolated toward the outer edge of the ridge/sail. */
  crestTone?: Rgb;
  /** Side-to-side sway at the rear of the ridge, as a fraction of body length. */
  sway: number;
  /** A tall fin seen from above: it leans over with the stroke and the turn. */
  lean?: boolean;
  mirror?: boolean;
  shadow?: boolean;
}
export interface MarkArt {
  t: number;
  across: number;
  length: number;
  width: number;
  tone: Rgb;
  /** Optional darker/cooler outer rim color for 3D spherical/sac shading. */
  rimTone?: Rgb;
  /** Optional sun-oriented dewy specular highlight on translucent sacs. */
  glint?: Rgb;
  sides: number;
  mirror?: boolean;
  /** Drawn before the body, so the body overlaps it. */
  under?: boolean;
  shadow?: boolean;
  /** Fluid sacs: the radius breathes with the stroke and lags behind a turn. */
  jiggle?: number;
}
/** Smooth organic pattern elements layered over the volumetrically shaded body. */
export type BodyPattern =
  | {
      kind: "patch";
      /** Center along spine `t` in [0,1] and normalized across `[-1,1]`. */
      t: number;
      across: number;
      /** Radii along spine (`rt`) and across half-width (`ra`). */
      rt: number;
      ra: number;
      tone: Rgb;
      seed: number;
      sides?: number;
    }
  | {
      kind: "band";
      /** Leading and trailing spine coordinates along the dorsal ridge. */
      tStart: number;
      tEnd: number;
      /** Backward slant (+) from ridge to flank edge for clean chevron bands. */
      slant: number;
      tone: Rgb;
    }
  | {
      kind: "diamond";
      /** Sculpted bony scute plate or sensory fleck in body space. */
      t: number;
      across: number;
      rt: number;
      ra: number;
      tone: Rgb;
      mirror?: boolean;
    };
export interface LineArt {
  from: Vertex;
  to: Vertex;
  tone: Rgb;
  mirror?: boolean;
  /** Attached to one tangent, so it can reach ahead of the snout. */
  rigid?: boolean;
}
export interface EyeArt { t: number; across: number; radius: number; minimum: number; pupil: Rgb; glint: boolean; sides: number }

export interface SpeciesArt {
  stations: readonly number[];
  widths: readonly number[];
  bands: readonly number[];
  palette: readonly Rgb[];
  /** Builds one fish slot's fixed base coat: a palette index for each body cell. */
  coat: (slot: number) => (t: number, across: number) => number;
  /** Optional smooth organic markings (saddles, chevron bands, scute diamonds) per slot. */
  patterns?: (slot: number) => readonly BodyPattern[];
  /** Front fraction of body length that stays straight and rigid (cartilaginous rostrum). */
  rigidHead?: number;
  /** Plump front-torso rigidity (0..1) so fancy goldfish waddle at the waist, not bend in half. */
  torsoStiffness?: number;
  /** How strongly a scale glint slides down the lit flank. */
  shimmer: number;
  glintTone: Rgb;
  tail: TailArt;
  fins: readonly FinArt[];
  ridges: readonly RidgeArt[];
  marks: readonly MarkArt[];
  lines: readonly LineArt[];
  eye: EyeArt;
  mouth?: Rgb;
}

const SIX_BANDS = [-1, -0.66, -0.3, 0, 0.3, 0.66, 1] as const;

/** Half the body's width at `t`, read from its stations. */
export function widthAt(art: Pick<SpeciesArt, "stations" | "widths">, t: number): number {
  const {stations, widths} = art;
  if (t <= stations[0]) return widths[0];
  for (let i = 1; i < stations.length; i++) {
    if (t <= stations[i]) return widths[i - 1] + (widths[i] - widths[i - 1]) * (t - stations[i - 1]) / (stations[i] - stations[i - 1]);
  }
  return widths[widths.length - 1];
}

/** A stable per-slot random stream, so a fish keeps its coat through reloads. */
export function slotRandom(slot: number, salt: number): () => number {
  let state = (Math.imul(slot + 1, 0x9e3779b1) ^ salt) >>> 0 || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state / 0x100000000;
  };
}

// ---- Large ---------------------------------------------------------------

// Sterlet (Acipenser ruthenus): velvety dark olive-charcoal armored body, rigid
// pointed rostrum with pale sensory barbels, sculpted pearl-ivory bony scute rows,
// broad horizontal delta pectorals with unmistakable crisp white outer edges, and
// a seamless heterocercal shark tail.
const STERLET_BACK: Rgb = [58, 63, 60];
const STERLET_FLANK: Rgb = [88, 92, 84];
const STERLET_RIM: Rgb = [128, 130, 118];
const STERLET_SNOUT: Rgb = [118, 120, 110];
const STERLET_SNOUT_EDGE: Rgb = [166, 166, 152];
const STERLET_SCUTE_DORSAL: Rgb = [190, 188, 170];
const STERLET_SCUTE_LATERAL: Rgb = [170, 168, 152];
const sterletBody = {
  stations: [0, 0.04, 0.1, 0.16, 0.22, 0.28, 0.36, 0.48, 0.6, 0.72, 0.83, 0.92, 1],
  widths: [0.008, 0.017, 0.03, 0.047, 0.068, 0.084, 0.088, 0.083, 0.073, 0.06, 0.046, 0.035, 0.028],
};
const sterletScutes: readonly BodyPattern[] = [
  // Dorsal midline bony scute plates (behind skull to rear dorsal fin)
  ...[0.26, 0.31, 0.36, 0.41, 0.46, 0.51, 0.56, 0.61, 0.66].map((t): BodyPattern => ({
    kind: "diamond", t, across: 0, rt: 0.015, ra: 0.15, tone: STERLET_SCUTE_DORSAL,
  })),
  // Paired lateral scute rows tracing the armored flanks
  ...[0.28, 0.35, 0.42, 0.49, 0.56, 0.63, 0.7, 0.77, 0.84].map((t): BodyPattern => ({
    kind: "diamond", t, across: 0.68, rt: 0.014, ra: 0.12, tone: STERLET_SCUTE_LATERAL, mirror: true,
  })),
];
const sterlet: SpeciesArt = {
  ...sterletBody,
  bands: SIX_BANDS,
  rigidHead: 0.22,
  palette: [STERLET_BACK, STERLET_FLANK, STERLET_RIM, STERLET_SNOUT, STERLET_SNOUT_EDGE],
  coat: () => (t, across) => {
    const side = Math.abs(across);
    if (t < 0.14) return side < 0.4 ? 3 : 4;
    if (t < 0.23) return side < 0.36 ? 0 : side < 0.7 ? 1 : 4;
    return side < 0.34 ? 0 : side < 0.7 ? 1 : 2;
  },
  patterns: () => sterletScutes,
  shimmer: 0.32,
  glintTone: [176, 178, 166],
  tail: {
    flex: 0.72,
    wave: 0.35,
    rayTone: [158, 160, 148],
    layers: [{
      // Heterocercal shark tail laid flat; starts cleanly inside peduncle (t=0.90)
      // and meets symmetrically at the notch [1.1, 0] with zero peduncle gap.
      left: [[0.9, 0.028], [1.0, 0.056], [1.1, 0.088], [1.21, 0.114], [1.32, 0.128], [1.39, 0.095], [1.28, 0.044], [1.17, 0.015], [1.1, 0]],
      right: [[0.9, 0.028], [0.99, 0.052], [1.05, 0.074], [1.11, 0.086], [1.15, 0.056], [1.13, 0.022], [1.1, 0]],
      root: [56, 61, 58], tip: [118, 122, 114], shadow: true,
    }],
    rays: [{from: [0.98, 0.032], to: [1.31, 0.102], side: "left"}],
  },
  fins: [
    // Signature Acipenser ruthenus broad horizontal pectorals with crisp white outer margin
    {contour: [[-0.08, -0.24], [0, 0.24], [0.42, 0.34], [0.88, 0.34], [1, 0.14], [0.68, -0.1], [0.3, -0.2]], t: 0.28, inset: 0.84, reach: 0.205, rest: 0.64, spread: 0.18, scull: 0.26,
      tone: [64, 68, 66], tipTone: [96, 100, 96], leadingTone: [220, 222, 210], edge: {from: 2, to: 3, tone: [232, 232, 220]}},
    {contour: [[-0.08, -0.26], [-0.08, 0.26], [0.52, 0.28], [1, 0.12], [0.7, -0.18], [0.3, -0.26]], t: 0.62, inset: 0.84, reach: 0.098, rest: 0.56, spread: 0.18, scull: 0.2,
      tone: [72, 76, 72], tipTone: [114, 116, 108]},
  ],
  ridges: [{contour: [[0.67, 0], [0.72, 0.017], [0.81, 0.013], [0.84, 0], [0.81, -0.013], [0.72, -0.017]], tone: [52, 56, 54], crestTone: [92, 96, 90], sway: 0.01}],
  marks: [],
  lines: [
    // Subtle sensory barbels peeking smoothly under the rigid pointed snout
    {from: [0.04, 0.012], to: [0.008, 0.028], tone: [192, 190, 174], mirror: true, rigid: true},
    {from: [0.075, 0.018], to: [0.048, 0.04], tone: [192, 190, 174], mirror: true, rigid: true},
  ],
  eye: {t: 0.215, across: 0.056, radius: 0.016, minimum: 0.64, pupil: [24, 24, 26], glint: false, sides: 5},
};

// Chinese high-fin banded shark (Myxocyprinus asiaticus, 胭脂鱼): juvenile's luminous
// warm ivory head and delicate rouge-blush ("胭脂") mid-body crossed by three silky,
// crisp slanting velvet-ink bands, a graceful leaning two-tone dorsal sail, and a
// symmetrical translucent warm-ivory forked tail with velvet-ink root.
const BAND_CREAM: Rgb = [234, 218, 188];
const BAND_ROSE: Rgb = [236, 178, 152];
const BAND_HEAD: Rgb = [226, 206, 174];
const BAND_INK: Rgb = [54, 44, 46];
const BAND_INK_SOFT: Rgb = [72, 58, 58];
const highFin: SpeciesArt = {
  stations: [0, 0.04, 0.1, 0.17, 0.25, 0.34, 0.44, 0.55, 0.66, 0.77, 0.87, 0.94, 1],
  widths: [0.038, 0.068, 0.096, 0.118, 0.136, 0.146, 0.142, 0.124, 0.102, 0.078, 0.054, 0.039, 0.03],
  bands: SIX_BANDS,
  rigidHead: 0.12,
  palette: [BAND_CREAM, BAND_INK, BAND_ROSE, BAND_HEAD],
  coat: () => (t) => {
    if (t < 0.21) return 3;
    if (t >= 0.36 && t <= 0.68) return 2;
    return 0;
  },
  patterns: slot => {
    const shift = (slotRandom(slot, 0x68666e32)() - 0.5) * 0.022;
    return [
      {kind: "band", tStart: 0.22 + shift, tEnd: 0.315 + shift, slant: 0.055, tone: BAND_INK},
      {kind: "band", tStart: 0.45 + shift, tEnd: 0.56 + shift, slant: 0.065, tone: BAND_INK},
      {kind: "band", tStart: 0.7 + shift, tEnd: 0.795 + shift, slant: 0.055, tone: BAND_INK},
      {kind: "band", tStart: 0.91, tEnd: 0.985, slant: 0.015, tone: BAND_INK_SOFT},
    ];
  },
  shimmer: 0.36,
  glintTone: [248, 232, 206],
  tail: {
    flex: 0.95,
    wave: 0.45,
    rayTone: [184, 162, 138],
    layers: [{
      left: [[0.92, 0.03], [1.03, 0.088], [1.15, 0.165], [1.27, 0.228], [1.38, 0.258], [1.36, 0.178], [1.29, 0.088], [1.23, 0]],
      root: [84, 68, 66], tip: [236, 222, 198], shadow: true,
    }],
    rays: [{from: [0.99, 0.036], to: [1.3, 0.185]}],
  },
  fins: [
    {contour: [[-0.1, -0.32], [-0.1, 0.3], [0.36, 0.42], [0.8, 0.42], [1, 0.22], [0.88, -0.08], [0.46, -0.28]], t: 0.26, inset: 0.84, reach: 0.215, rest: 0.44, spread: 0.68, scull: 0.95,
      tone: [62, 50, 50], tipTone: [128, 110, 100], leadingTone: [218, 198, 168], edge: {from: 2, to: 3, tone: [228, 210, 180]}},
    {contour: [[-0.1, -0.28], [-0.1, 0.28], [0.6, 0.32], [1, 0.08], [0.56, -0.28]], t: 0.56, inset: 0.82, reach: 0.13, rest: 0.42, spread: 0.28, scull: 0.3,
      tone: [70, 58, 56], tipTone: [142, 124, 110]},
  ],
  ridges: [
    // Graceful high dorsal sail leaning gently with each stroke
    {contour: [[0.27, 0.007], [0.32, 0.056], [0.365, 0.092], [0.415, 0.084], [0.47, 0.044], [0.57, 0.018], [0.7, 0.01], [0.8, 0.004], [0.8, -0.004], [0.52, -0.008], [0.27, -0.007]],
      tone: [56, 46, 48], crestTone: [132, 104, 94], sway: 0.01, lean: true, shadow: true},
    {contour: [[0.285, 0.008], [0.328, 0.054], [0.365, 0.084], [0.382, 0.072], [0.342, 0.036], [0.304, 0.004]],
      tone: [236, 204, 174], crestTone: [246, 228, 202], sway: 0.01, lean: true},
  ],
  marks: [{t: 0.014, across: 0.028, length: 0.015, width: 0.017, tone: [204, 152, 126], sides: 5, mirror: true}],
  lines: [
    {from: [0.195, 0.048], to: [0.21, 0.112], tone: [168, 140, 110], mirror: true},
    {from: [0.21, 0.112], to: [0.195, 0.138], tone: [168, 140, 110], mirror: true},
  ],
  eye: {t: 0.095, across: 0.07, radius: 0.025, minimum: 0.8, pupil: [24, 20, 22], glint: true, sides: 6},
};

// American paddlefish (Polyodon spathula, 匙吻鲟): rigid cartilaginous spoon-ended
// rostrum (never bends on turns), unified velvety blue-slate to luminous silver-slate
// scaleless skin, sleek integrated opercular flaps, and a deeply forked shark tail.
const PADDLE_DORSAL: Rgb = [74, 96, 118];
const PADDLE_FLANK: Rgb = [114, 138, 156];
const PADDLE_SILVER: Rgb = [170, 188, 198];
const PADDLE_BLADE: Rgb = [184, 196, 200];
const PADDLE_KEEL: Rgb = [132, 148, 158];
const paddlePatterns: readonly BodyPattern[] = [
  // Subtle sensory-pore stipple along the flat spoon blade
  ...[0.06, 0.12, 0.18, 0.24].map((t): BodyPattern => ({
    kind: "diamond", t, across: 0.56, rt: 0.012, ra: 0.12, tone: [148, 162, 170], mirror: true,
  })),
  // Subtle slate dorsal pineal/cranial shadow
  {kind: "diamond", t: 0.37, across: 0, rt: 0.022, ra: 0.24, tone: [62, 82, 102]},
];
const paddlefish: SpeciesArt = {
  stations: [0, 0.016, 0.045, 0.1, 0.16, 0.23, 0.295, 0.34, 0.39, 0.45, 0.53, 0.63, 0.73, 0.83, 0.92, 1],
  widths: [0.023, 0.04, 0.052, 0.056, 0.051, 0.039, 0.028, 0.039, 0.076, 0.102, 0.108, 0.095, 0.075, 0.055, 0.038, 0.028],
  bands: SIX_BANDS,
  rigidHead: 0.35,
  palette: [PADDLE_DORSAL, PADDLE_FLANK, PADDLE_SILVER, PADDLE_BLADE, PADDLE_KEEL],
  coat: () => (t, across) => {
    const side = Math.abs(across);
    if (t < 0.31) return side < 0.3 ? 4 : 3;
    if (t < 0.36) return side < 0.32 ? 0 : 1;
    return side < 0.32 ? 0 : side < 0.68 ? 1 : 2;
  },
  patterns: () => paddlePatterns,
  shimmer: 0.28,
  glintTone: [212, 224, 230],
  tail: {
    flex: 0.82,
    wave: 0.42,
    rayTone: [164, 180, 190],
    layers: [{
      left: [[0.92, 0.028], [1.03, 0.062], [1.13, 0.108], [1.24, 0.154], [1.37, 0.192], [1.35, 0.114], [1.26, 0.05], [1.18, 0]],
      right: [[0.92, 0.028], [1.02, 0.054], [1.1, 0.088], [1.18, 0.12], [1.26, 0.14], [1.25, 0.082], [1.2, 0.036], [1.18, 0]],
      root: [76, 98, 118], tip: [142, 162, 176], shadow: true,
    }],
    rays: [{from: [0.99, 0.03], to: [1.3, 0.142], side: "left"}],
  },
  fins: [
    {contour: [[-0.1, -0.2], [-0.1, 0.22], [0.44, 0.28], [1, 0.2], [0.78, -0.04], [0.3, -0.18]], t: 0.47, inset: 0.84, reach: 0.145, rest: 0.46, spread: 0.42, scull: 0.46,
      tone: [80, 102, 122], tipTone: [140, 160, 174]},
    {contour: [[-0.1, -0.22], [-0.1, 0.22], [0.6, 0.24], [1, 0.1], [0.6, -0.2]], t: 0.68, inset: 0.84, reach: 0.075, rest: 0.42, spread: 0.2, scull: 0.2,
      tone: [88, 110, 128], tipTone: [144, 164, 176]},
  ],
  ridges: [
    // Sleek silver-slate opercular gill flaps flowing organically from the skull
    {contour: [[0.385, 0.052], [0.44, 0.098], [0.53, 0.124], [0.635, 0.088], [0.53, 0.072], [0.44, 0.056]],
      tone: [122, 144, 160], crestTone: [168, 186, 196], sway: 0, mirror: true, shadow: true},
    {contour: [[0.67, 0], [0.72, 0.014], [0.79, 0.015], [0.82, 0.002], [0.8, -0.013], [0.72, -0.013]],
      tone: [68, 88, 108], crestTone: [112, 134, 150], sway: 0.011},
  ],
  marks: [
    {t: 0.46, across: 0.086, length: 0.013, width: 0.008, tone: [84, 104, 122], sides: 4, mirror: true},
    {t: 0.525, across: 0.098, length: 0.012, width: 0.008, tone: [88, 108, 126], sides: 4, mirror: true},
    {t: 0.58, across: 0.088, length: 0.01, width: 0.007, tone: [96, 116, 132], sides: 4, mirror: true},
  ],
  lines: [{from: [0.03, 0], to: [0.16, 0], tone: PADDLE_KEEL}, {from: [0.16, 0], to: [0.31, 0], tone: PADDLE_KEEL}],
  eye: {t: 0.348, across: 0.035, radius: 0.013, minimum: 0.64, pupil: [22, 26, 32], glint: false, sides: 5},
};

// ---- Medium --------------------------------------------------------------

// Ranchu (兰寿): judged from above — broad oval-coin back with no dorsal fin,
// lush sculpted raspberry wen hood, plump waddling torso, strong tail peduncle,
// and crisp 45°-swept symmetrical tucked twin tail. Three breeder coats: Sarasa
// red-and-white, tiger-gold, and Tancho red-cap.
const RANCHU_CREAM: Rgb = [246, 236, 216];
const RANCHU_RED: Rgb = [222, 74, 38];
const RANCHU_HOOD: Rgb = [208, 58, 38];
const RANCHU_GOLD: Rgb = [242, 154, 68];
const RANCHU_WEN_LIGHT: Rgb = [238, 110, 70];
const RANCHU_WEN_RIM: Rgb = [196, 62, 42];
const ranchu: SpeciesArt = {
  stations: [0, 0.05, 0.12, 0.19, 0.25, 0.33, 0.44, 0.56, 0.68, 0.79, 0.89, 1],
  widths: [0.135, 0.22, 0.275, 0.298, 0.29, 0.316, 0.336, 0.334, 0.304, 0.242, 0.164, 0.088],
  bands: SIX_BANDS,
  torsoStiffness: 0.45,
  palette: [RANCHU_CREAM, RANCHU_RED, RANCHU_HOOD, RANCHU_GOLD],
  coat: slot => {
    const variant = slot % 3;
    return (t, across) => {
      if (t < 0.23) return variant === 1 ? 3 : 2;
      if (variant === 1) return Math.abs(across) > 0.66 ? 3 : 1;
      return 0;
    };
  },
  patterns: slot => {
    const random = slotRandom(slot, 0x72616e32);
    const variant = slot % 3;
    if (variant === 0) {
      // Classic Sarasa: bold sweeping velvety vermilion saddles on porcelain white
      return [
        {kind: "patch", t: 0.39 + (random() - 0.5) * 0.05, across: (random() - 0.5) * 0.45, rt: 0.13, ra: 0.72, tone: RANCHU_RED, seed: slot * 3.1 + 1.1},
        {kind: "patch", t: 0.64 + (random() - 0.5) * 0.05, across: (random() - 0.5) * 0.5, rt: 0.125, ra: 0.68, tone: RANCHU_RED, seed: slot * 3.1 + 2.7},
        {kind: "patch", t: 0.85 + (random() - 0.5) * 0.03, across: (random() - 0.5) * 0.35, rt: 0.075, ra: 0.52, tone: RANCHU_RED, seed: slot * 3.1 + 4.3},
      ];
    }
    if (variant === 1) {
      // Tiger-gold: warm glowing vermilion-amber dorsal highlights
      return [
        {kind: "patch", t: 0.42, across: 0.06, rt: 0.16, ra: 0.52, tone: [232, 92, 42], seed: slot * 2.3 + 0.8},
        {kind: "patch", t: 0.68, across: -0.06, rt: 0.14, ra: 0.48, tone: [236, 108, 48], seed: slot * 2.3 + 2.1},
        {kind: "patch", t: 0.86, across: 0, rt: 0.08, ra: 0.36, tone: RANCHU_GOLD, seed: slot * 2.3 + 3.5},
      ];
    }
    // Tancho: pristine porcelain body with a subtle crimson peduncle kiss & warm cream sheen
    return [
      {kind: "patch", t: 0.83, across: 0, rt: 0.095, ra: 0.44, tone: RANCHU_RED, seed: slot * 1.9 + 0.5},
      {kind: "patch", t: 0.46, across: 0, rt: 0.14, ra: 0.46, tone: [250, 242, 226], seed: slot * 1.9 + 1.7},
      {kind: "patch", t: 0.65, across: 0, rt: 0.11, ra: 0.38, tone: [248, 238, 220], seed: slot * 1.9 + 2.9},
    ];
  },
  shimmer: 0.58,
  glintTone: [255, 246, 228],
  tail: {
    flex: 1.0,
    wave: 0.26,
    rayTone: [228, 152, 114],
    layers: [{
      // Broad, crisp, symmetrical tucked twin tail with rounded 45°-swept shoulders
      left: [[0.92, 0.036], [0.98, 0.11], [1.05, 0.21], [1.15, 0.282], [1.26, 0.284], [1.33, 0.205], [1.28, 0.108], [1.2, 0.044], [1.15, 0]],
      root: [238, 134, 92], tip: [250, 230, 208], shadow: true,
    }],
    rays: [{from: [0.99, 0.045], to: [1.2, 0.2]}, {from: [1.0, 0.032], to: [1.22, 0.105]}],
  },
  fins: [
    {contour: [[-0.12, -0.38], [-0.12, 0.38], [0.34, 0.5], [0.78, 0.48], [1, 0.18], [0.82, -0.2], [0.4, -0.4]], t: 0.31, inset: 0.85, reach: 0.175, rest: 0.42, spread: 0.68, scull: 0.95,
      tone: [240, 168, 128], tipTone: [250, 228, 204]},
    {contour: [[-0.12, -0.34], [-0.12, 0.34], [0.6, 0.38], [1, 0.08], [0.56, -0.34]], t: 0.58, inset: 0.85, reach: 0.1, rest: 0.42, spread: 0.28, scull: 0.3,
      tone: [244, 186, 152], tipTone: [250, 232, 212]},
  ],
  ridges: [],
  marks: [
    // Plush, sculpted raspberry wen across forehead and plump cheeks
    {t: 0.055, across: 0, length: 0.055, width: 0.115, tone: RANCHU_WEN_LIGHT, rimTone: RANCHU_WEN_RIM, sides: 8},
    {t: 0.1, across: 0.145, length: 0.052, width: 0.082, tone: RANCHU_WEN_LIGHT, rimTone: RANCHU_WEN_RIM, sides: 8, mirror: true},
    {t: 0.148, across: 0, length: 0.046, width: 0.076, tone: [232, 92, 58], rimTone: RANCHU_WEN_RIM, sides: 7},
    {t: 0.205, across: 0.095, length: 0.04, width: 0.068, tone: [230, 96, 62], rimTone: RANCHU_WEN_RIM, sides: 7, mirror: true},
  ],
  lines: [],
  eye: {t: 0.158, across: 0.205, radius: 0.032, minimum: 0.8, pupil: [26, 20, 18], glint: true, sides: 6},
  mouth: [154, 58, 52],
};

// Panda butterfly telescope (熊猫蝶尾龙睛): Chinese top-view ink-wash porcelain art.
// Pure luminous warm-porcelain body with bold, crisp velvety sumi-ink saddles, glossy
// symmetrical telescope eyes, ink-black pectorals, and a wide 180°-spread layered
// silk butterfly tail (ink outer border framing a glowing pearlescent wing core).
const PANDA_PEARL: Rgb = [244, 240, 232];
const PANDA_INK: Rgb = [40, 42, 48];
const PANDA_MIST: Rgb = [194, 196, 198];
const WING: readonly Vertex[] = [
  [0.92, 0.028], [0.95, 0.12], [0.96, 0.29], [1.0, 0.49], [1.11, 0.65],
  [1.25, 0.68], [1.38, 0.59], [1.42, 0.47], [1.36, 0.37], [1.49, 0.29],
  [1.54, 0.16], [1.45, 0.065], [1.26, 0.022], [1.02, 0.006],
];
const wingCore: readonly Vertex[] = WING.slice(0, 13).map(([t, across]): Vertex => [
  0.96 + (t - 0.96) * 0.74,
  across * 0.74,
]);
const pandaButterfly: SpeciesArt = {
  stations: [0, 0.05, 0.12, 0.2, 0.3, 0.42, 0.54, 0.66, 0.78, 0.89, 1],
  widths: [0.098, 0.155, 0.19, 0.22, 0.256, 0.27, 0.26, 0.225, 0.17, 0.106, 0.056],
  bands: SIX_BANDS,
  torsoStiffness: 0.38,
  palette: [PANDA_PEARL, PANDA_INK, PANDA_MIST],
  coat: slot => (t) => (slot % 2 === 0 && t < 0.055 ? 1 : 0),
  patterns: slot => {
    const random = slotRandom(slot, 0x70616e32);
    const flip = slot % 2 === 0 ? 1 : -1;
    // Crisp, painterly velvet-sumi panda blocks (3 balanced saddles/caps per fish)
    return [
      {kind: "patch", t: 0.36 + (random() - 0.5) * 0.05, across: flip * (0.14 + random() * 0.16), rt: 0.135, ra: 0.72, tone: PANDA_INK, seed: slot * 2.7 + 0.9},
      {kind: "patch", t: 0.64 + (random() - 0.5) * 0.05, across: -flip * (0.18 + random() * 0.18), rt: 0.125, ra: 0.64, tone: PANDA_INK, seed: slot * 2.7 + 2.3},
      {kind: "patch", t: 0.89, across: 0, rt: 0.085, ra: 0.76, tone: PANDA_INK, seed: slot * 2.7 + 4.1},
    ];
  },
  shimmer: 0.48,
  glintTone: [255, 255, 252],
  tail: {
    flex: 1.05,
    wave: 0.22,
    rayTone: [164, 166, 174],
    layers: [
      {left: WING, root: PANDA_INK, tip: [68, 70, 80], shadow: true},
      {left: wingCore, root: [246, 242, 234], tip: [222, 224, 226]},
    ],
    rays: [
      {from: [1.0, 0.08], to: [1.14, 0.36]},
      {from: [1.03, 0.05], to: [1.3, 0.19]},
    ],
  },
  fins: [
    {contour: [[-0.12, -0.3], [-0.12, 0.34], [0.32, 0.44], [0.78, 0.5], [1, 0.24], [0.84, -0.12], [0.4, -0.3]], t: 0.28, inset: 0.85, reach: 0.265, rest: 0.44, spread: 0.68, scull: 0.95,
      tone: [44, 46, 54], tipTone: [116, 118, 128]},
    {contour: [[-0.12, -0.28], [-0.12, 0.28], [0.6, 0.34], [1, 0.08], [0.56, -0.28]], t: 0.56, inset: 0.85, reach: 0.155, rest: 0.42, spread: 0.28, scull: 0.3,
      tone: [52, 54, 62], tipTone: [128, 130, 140]},
  ],
  ridges: [{contour: [[0.3, 0.011], [0.4, 0.026], [0.54, 0.026], [0.72, 0.011], [0.8, 0], [0.72, -0.011], [0.54, -0.016], [0.4, -0.016], [0.3, -0.011]],
    tone: [38, 40, 46], crestTone: [74, 76, 86], sway: 0.01, lean: true}],
  marks: [
    // Porcelain cheek stalks cradling glossy velvet-black telescope eye domes
    {t: 0.125, across: 0.195, length: 0.056, width: 0.105, tone: PANDA_PEARL, rimTone: [204, 202, 196], sides: 7, mirror: true, under: true, shadow: true},
    {t: 0.125, across: 0.268, length: 0.076, width: 0.078, tone: [50, 52, 60], rimTone: [26, 26, 32], sides: 10, mirror: true, under: true, shadow: true},
  ],
  lines: [],
  eye: {t: 0.125, across: 0.275, radius: 0.04, minimum: 0.9, pupil: [16, 16, 20], glint: true, sides: 7},
};

// Bubble eye (水泡眼): streamlined backless oval body in warm tangerine-vermilion
// & porcelain coats, twin translucent glistening peach-amber water sacs with dewy
// sun-oriented specular highlights that jiggle as it swims, and an airy silk fan tail.
const BUBBLE_DEEP: Rgb = [232, 110, 46];
const BUBBLE_GOLD: Rgb = [244, 168, 86];
const BUBBLE_CREAM: Rgb = [248, 236, 214];
const SAC_OUTER: Rgb = [212, 182, 144];
const SAC_RIM: Rgb = [174, 156, 130];
const SAC_FLUID: Rgb = [240, 218, 186];
const SAC_FLUID_RIM: Rgb = [220, 192, 154];
const SAC_GLINT: Rgb = [255, 252, 244];
const bubbleEye: SpeciesArt = {
  stations: [0, 0.06, 0.14, 0.24, 0.36, 0.48, 0.6, 0.72, 0.84, 0.93, 1],
  widths: [0.072, 0.114, 0.154, 0.188, 0.212, 0.22, 0.206, 0.172, 0.124, 0.08, 0.048],
  bands: SIX_BANDS,
  torsoStiffness: 0.35,
  palette: [BUBBLE_DEEP, BUBBLE_GOLD, BUBBLE_CREAM],
  coat: slot => {
    const variant = slot % 3;
    return (_t, across) => {
      const side = Math.abs(across);
      if (variant === 0) return side < 0.34 ? 1 : 2;
      if (variant === 1) return side < 0.36 ? 0 : side < 0.72 ? 1 : 2;
      return 2;
    };
  },
  patterns: slot => {
    const random = slotRandom(slot, 0x62756232);
    const variant = slot % 3;
    if (variant === 1) {
      return [
        {kind: "patch", t: 0.44 + random() * 0.12, across: (random() - 0.5) * 0.55, rt: 0.12, ra: 0.56, tone: BUBBLE_CREAM, seed: slot * 2.5 + 1.1},
        {kind: "patch", t: 0.72 + (random() - 0.5) * 0.08, across: (random() - 0.5) * 0.45, rt: 0.11, ra: 0.5, tone: [236, 128, 58], seed: slot * 2.5 + 2.7},
      ];
    }
    return [
      {kind: "patch", t: 0.38 + (random() - 0.5) * 0.07, across: (random() - 0.5) * 0.45, rt: 0.15, ra: 0.74, tone: BUBBLE_DEEP, seed: slot * 2.5 + 0.8},
      {kind: "patch", t: 0.68 + (random() - 0.5) * 0.07, across: (random() - 0.5) * 0.5, rt: 0.14, ra: 0.66, tone: variant === 0 ? BUBBLE_GOLD : BUBBLE_DEEP, seed: slot * 2.5 + 2.2},
    ];
  },
  shimmer: 0.64,
  glintTone: [255, 246, 226],
  tail: {
    flex: 1.25,
    wave: 0.65,
    rayTone: [232, 206, 178],
    layers: [{
      left: [[0.92, 0.032], [1.04, 0.082], [1.18, 0.16], [1.34, 0.235], [1.49, 0.285], [1.61, 0.295], [1.67, 0.215], [1.61, 0.115], [1.53, 0.048], [1.47, 0]],
      root: [244, 168, 108], tip: [250, 240, 224], shadow: true,
    }],
    rays: [{from: [1.0, 0.032], to: [1.52, 0.2]}, {from: [1.0, 0.022], to: [1.46, 0.098]}],
  },
  fins: [
    {contour: [[-0.12, -0.3], [-0.12, 0.32], [0.32, 0.38], [0.8, 0.34], [1, 0.14], [0.82, -0.1], [0.4, -0.28]], t: 0.31, inset: 0.85, reach: 0.22, rest: 0.32, spread: 0.68, scull: 0.95,
      tone: [244, 196, 154], tipTone: [250, 236, 218]},
    {contour: [[-0.12, -0.28], [-0.12, 0.28], [0.6, 0.28], [1, 0.08], [0.56, -0.26]], t: 0.58, inset: 0.85, reach: 0.12, rest: 0.32, spread: 0.28, scull: 0.3,
      tone: [246, 208, 172], tipTone: [250, 238, 222]},
  ],
  ridges: [],
  marks: [
    // Layered translucent glistening water-filled fluid sacs with sun-side dew glint
    {t: 0.088, across: 0.195, length: 0.158, width: 0.166, tone: SAC_OUTER, rimTone: SAC_RIM, sides: 12, mirror: true, under: true, shadow: true, jiggle: 1},
    {t: 0.084, across: 0.198, length: 0.132, width: 0.138, tone: SAC_FLUID, rimTone: SAC_FLUID_RIM, glint: SAC_GLINT, sides: 10, mirror: true, under: true, jiggle: 1},
  ],
  lines: [],
  eye: {t: 0.122, across: 0.128, radius: 0.025, minimum: 0.74, pupil: [30, 24, 22], glint: true, sides: 6},
  mouth: [176, 92, 66],
};

// Golden orfe (Leuciscus idus, 金色高体雅罗鱼): sleek sunlit dart cruising near
// the surface — radiant apricot-gold dorsal sheen smoothly melting into champagne-peach
// flanks, subtle delicate bronze head speckles, and a clean gossamer fork.
const orfe: SpeciesArt = {
  stations: [0, 0.035, 0.09, 0.17, 0.27, 0.39, 0.52, 0.65, 0.77, 0.88, 1],
  widths: [0.028, 0.052, 0.075, 0.094, 0.106, 0.105, 0.092, 0.075, 0.056, 0.039, 0.028],
  bands: SIX_BANDS,
  palette: [[236, 124, 52], [246, 172, 94], [248, 224, 190], [214, 108, 48]],
  coat: slot => {
    const crown = slot % 3;
    return (t, across) => {
      const side = Math.abs(across);
      if (crown === 1 && t > 0.12 && t < 0.28 && side < 0.34) return 3;
      if (crown === 2 && t > 0.26 && t < 0.44 && side < 0.34) return 1;
      return side < 0.34 ? 0 : side < 0.68 ? 1 : 2;
    };
  },
  patterns: slot => {
    const random = slotRandom(slot, 0x6f726632);
    // Delicate natural bronze head & shoulder speckles
    return Array.from({length: 4}, (_, i): BodyPattern => ({
      kind: "patch",
      t: 0.11 + i * 0.065 + (random() - 0.5) * 0.03,
      across: (random() - 0.5) * 0.9,
      rt: 0.02,
      ra: 0.16,
      tone: [176, 102, 58],
      seed: slot * 3.7 + i * 1.3,
      sides: 6,
    }));
  },
  shimmer: 0.94,
  glintTone: [255, 240, 206],
  tail: {
    flex: 0.95,
    wave: 0.45,
    rayTone: [238, 168, 108],
    layers: [{
      left: [[0.92, 0.028], [1.03, 0.074], [1.15, 0.14], [1.28, 0.205], [1.41, 0.252], [1.38, 0.168], [1.29, 0.08], [1.22, 0]],
      root: [240, 146, 78], tip: [250, 228, 198], shadow: true,
    }],
    rays: [{from: [0.99, 0.028], to: [1.3, 0.15]}],
  },
  fins: [
    {contour: [[-0.12, -0.2], [-0.12, 0.24], [0.44, 0.25], [1, 0.14], [0.74, -0.04], [0.3, -0.18]], t: 0.25, inset: 0.84, reach: 0.16, rest: 0.24, spread: 0.68, scull: 0.88,
      tone: [244, 198, 156], tipTone: [250, 232, 208]},
    {contour: [[-0.12, -0.2], [-0.12, 0.22], [0.6, 0.2], [1, 0.08], [0.58, -0.18]], t: 0.53, inset: 0.84, reach: 0.09, rest: 0.24, spread: 0.28, scull: 0.3,
      tone: [244, 202, 162], tipTone: [250, 232, 210]},
  ],
  ridges: [{contour: [[0.46, 0], [0.5, 0.013], [0.6, 0.019], [0.64, 0], [0.6, -0.019], [0.5, -0.013]], tone: [218, 104, 48], crestTone: [244, 174, 112], sway: 0.013}],
  marks: [],
  lines: [],
  eye: {t: 0.1, across: 0.058, radius: 0.017, minimum: 0.64, pupil: [32, 28, 26], glint: false, sides: 5},
};

export const SPECIES_ART: Record<SpineSpeciesId, SpeciesArt> = {
  sterlet, "high-fin": highFin, paddlefish,
  ranchu, "panda-butterfly": pandaButterfly, "bubble-eye": bubbleEye, orfe,
};

// ---- Small ---------------------------------------------------------------

/** Small species are Medaka in every way but color, in the same slots as a Medaka palette. */
export interface SmallSpeciesPalette { body: number; light: number; accent: number; fin: number; eye: number }

// One palette per shoal, a shade apart, as Medaka have. Tuned for harmony with
// Stillpond's celadon water and Kohaku vermilion rather than neon aquarium hues.
export const SMALL_SPECIES_PALETTES: Record<SmallSpeciesId, readonly SmallSpeciesPalette[]> = {
  // White Cloud minnow (唐鱼): warm bronze-olive back, gleaming gold stripe, painterly carmine-vermilion tail.
  "white-cloud": [
    {body: 0x9e9a62, light: 0xd8d29c, accent: 0xecc054, fin: 0xd95842, eye: 0x1e2b24},
    {body: 0x949866, light: 0xd0d29e, accent: 0xe4b856, fin: 0xd4604a, eye: 0x1e2b24},
    {body: 0xa69e5e, light: 0xe0d698, accent: 0xf2c858, fin: 0xe0543e, eye: 0x1e2b24},
    {body: 0x989468, light: 0xd2cea0, accent: 0xe6ba58, fin: 0xcf5a46, eye: 0x1e2b24},
  ],
  // Paradise fish (叉尾斗鱼): warm terracotta-amber back with iridescent jade-cerulean dorsal accent & teal fins.
  "paradise-fish": [
    {body: 0xd67c52, light: 0xefc29e, accent: 0x3e8ea2, fin: 0x56aebc, eye: 0x1c2830},
    {body: 0xcf7656, light: 0xeabca0, accent: 0x38869a, fin: 0x5ca8b6, eye: 0x1c2830},
    {body: 0xdc8252, light: 0xf2c69c, accent: 0x4496a8, fin: 0x4ca4b8, eye: 0x1c2830},
    {body: 0xca7256, light: 0xe6b69e, accent: 0x368296, fin: 0x62a4b2, eye: 0x1c2830},
  ],
};

/** Keeps each species' shoals from repeating Medaka's scatter. */
export const SMALL_SPECIES_SEEDS: Record<SmallSpeciesId, number> = {"white-cloud": 0x77636c64, "paradise-fish": 0x70617261};

/** How each species swims within the shared systems: proportions and pace, never new rules. */
export interface SpineSpeciesMotion {
  /** Body length range, in pond pixels. */
  length: readonly [number, number];
  /** Sets the swimming wave's amplitude. The silhouette comes from the art. */
  waveRatio: number;
  /** Multiplies cruising and top speed. */
  pace: number;
  /** Multiplies turning strength: a long body takes a wider circle. */
  agility: number;
  seed: number;
}
export const SPINE_SPECIES_MOTION: Record<SpineSpeciesId, SpineSpeciesMotion> = {
  sterlet: {length: [48, 57], waveRatio: 0.095, pace: 0.84, agility: 0.36, seed: 0x73746572},
  "high-fin": {length: [32, 40], waveRatio: 0.128, pace: 0.78, agility: 0.72, seed: 0x68696768},
  paddlefish: {length: [52, 62], waveRatio: 0.102, pace: 0.88, agility: 0.34, seed: 0x70616464},
  ranchu: {length: [21, 25.5], waveRatio: 0.118, pace: 0.58, agility: 0.88, seed: 0x72616e63},
  "panda-butterfly": {length: [20, 24.5], waveRatio: 0.118, pace: 0.6, agility: 0.86, seed: 0x7061726e},
  "bubble-eye": {length: [20, 24], waveRatio: 0.115, pace: 0.5, agility: 0.82, seed: 0x62756262},
  orfe: {length: [27, 33], waveRatio: 0.118, pace: 1.15, agility: 0.95, seed: 0x6f726665},
};
