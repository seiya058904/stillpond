import * as THREE from "three";
import { FISH } from "./config";
import { buildRenderSpine, LONG_TAIL_ANCHOR, longTailFlex, longTailOpening, membranePoint, sampleSwimSpine, type SwimBody } from "./fish-spine";
import { SwimState, type Koi } from "./koi";
import { clamp } from "./math";
import type { SpineSpeciesId } from "./settings/species";
import { SPECIES_ART, widthAt, type BodyPattern, type FinArt, type MarkArt, type MembraneArt, type RidgeArt, type Rgb, type SpeciesArt, type Vertex } from "./species-art";
import { SurfaceGeometryBatch } from "./surface-geometry";
import type { SurfaceWeather } from "./weather-pass";

/** Everything the artwork reads from a fish. */
export type SpeciesBody = SwimBody & Pick<Koi, "angularVelocity" | "finPhase" | "gulpAnimation" | "state" | "depth">;
export interface SpeciesFlock {
  readonly id: SpineSpeciesId;
  readonly visibleFish: number;
  readonly bodies: readonly SpeciesBody[];
}

const onScreen = ([r, g, b]: Rgb): THREE.Color => new THREE.Color().setRGB(r / 255, g / 255, b / 255);
const triangulate = (contour: readonly Vertex[]): readonly number[][] =>
  THREE.ShapeUtils.triangulateShape(contour.map(([x, y]) => new THREE.Vector2(x, y)), []);
const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / Math.max(edge1 - edge0, 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};
const WATER_TINT = new THREE.Color(0x548775);
const WHITE = new THREE.Color(1, 1, 1);
const BOTH_SIDES = [-1, 1] as const, ONE_SIDE = [1] as const;
const RAY_SIDES = {left: [-1], right: [1], both: BOTH_SIDES} as const;
const BAND_U = [-1, -0.66, -0.33, 0, 0.33, 0.66, 1] as const;

interface CompiledSide { contour: readonly Vertex[]; triangles: readonly number[][]; root: THREE.Color; tip: THREE.Color; from: number; to: number }
interface CompiledMembrane { sides: readonly [CompiledSide, CompiledSide]; shadow: boolean }
interface CompiledFin { art: FinArt; triangles: readonly number[][]; color: THREE.Color; tipColor?: THREE.Color; leadingColor?: THREE.Color; edge?: THREE.Color; rootWidth: number }
interface CompiledRidge { art: RidgeArt; triangles: readonly number[][]; color: THREE.Color; crestColor?: THREE.Color; maxAcross: number; from: number; span: number }
interface CompiledMark { art: MarkArt; color: THREE.Color; rimColor?: THREE.Color; glintColor?: THREE.Color }
type CompiledPattern =
  | { kind: "patch"; t: number; across: number; rt: number; ra: number; color: THREE.Color; sides: number; ringT: Float32Array; ringU: Float32Array }
  | { kind: "band"; tStart: number; tEnd: number; slant: number; color: THREE.Color }
  | { kind: "diamond"; t: number; across: number; rt: number; ra: number; color: THREE.Color; mirror: boolean };

export interface VertexBudget { shapes: number; shadows: number; lines: number; membranes: number }
export interface CompiledSpecies {
  art: SpeciesArt;
  palette: readonly THREE.Color[];
  glint: THREE.Color;
  tail: readonly CompiledMembrane[];
  /** Where the tail's traveling wave starts and how far it runs, shared by every lobe and layer. */
  waveFrom: number;
  waveSpan: number;
  rayColor: THREE.Color;
  fins: readonly CompiledFin[];
  ridges: readonly CompiledRidge[];
  under: readonly CompiledMark[];
  over: readonly CompiledMark[];
  lines: readonly { from: Vertex; to: Vertex; color: THREE.Color; mirror: boolean; rigid: boolean }[];
  eye: THREE.Color;
  mouth: THREE.Color | null;
  segments: number;
  bandCount: number;
  bandRadial: Float32Array;
  stationLong: Float32Array;
  budget: VertexBudget;
}

/**
 * Cuts a fin into strips along its length. The tail's wave only ever slides points
 * sideways by an amount that depends on `t`, and a triangle with one edge across the
 * fin keeps its exact area under that, so these strips cannot fold however it curves.
 */
export function membraneStrips(contour: readonly Vertex[]): {points: readonly Vertex[]; triangles: readonly number[][]} {
  const last = contour.reduce((far, point, index) => point[0] > contour[far][0] ? index : far, 0);
  const outer = contour.slice(0, last + 1), inner = [contour[0], ...contour.slice(last).reverse()];
  const ascending = (chain: readonly Vertex[]) => chain.every((point, index) => index === 0 || point[0] > chain[index - 1][0]);
  // A contour that doubles back along its length, like a notched wing, cannot be cut this way.
  if (!ascending(outer) || !ascending(inner)) return {points: contour, triangles: triangulate(contour)};
  const at = (chain: readonly Vertex[], t: number): number => {
    for (let i = 1; i < chain.length; i++) if (t <= chain[i][0]) return chain[i - 1][1] + (chain[i][1] - chain[i - 1][1]) * (t - chain[i - 1][0]) / (chain[i][0] - chain[i - 1][0]);
    return chain[chain.length - 1][1];
  };
  const stations = [...new Set([...outer, ...inner].map(([t]) => t))].sort((a, b) => a - b);
  const points: Vertex[] = [], triangles: number[][] = [];
  stations.forEach((t, index) => {
    points.push([t, at(outer, t)], [t, at(inner, t)]);
    if (index === 0) return;
    const a = (index - 1) * 2, b = a + 1, c = a + 2, d = a + 3;
    if (index > 1) triangles.push([a, b, d]);
    if (index < stations.length - 1) triangles.push([a, d, c]);
    else if (index === 1) triangles.push([a, d, c]);
  });
  return {points, triangles};
}

function compileSide(contour: readonly Vertex[], root: Rgb, tip: Rgb, curves: boolean): CompiledSide {
  const stations = contour.map(([t]) => t);
  const strips = curves ? membraneStrips(contour) : {points: contour, triangles: triangulate(contour)};
  return {contour: strips.points, triangles: strips.triangles, root: onScreen(root), tip: onScreen(tip), from: Math.min(...stations), to: Math.max(...stations)};
}

function compilePattern(pattern: BodyPattern): CompiledPattern {
  if (pattern.kind === "patch") {
    const sides = pattern.sides ?? 12;
    const ringT = new Float32Array(sides);
    const ringU = new Float32Array(sides);
    for (let i = 0; i < sides; i++) {
      const a = i / sides * Math.PI * 2;
      const wobble = 1 + Math.sin(a * 3 + pattern.seed) * 0.085 + Math.cos(a * 2 - pattern.seed * 0.7) * 0.05;
      ringT[i] = clamp(pattern.t + Math.cos(a) * pattern.rt * wobble, 0.01, 0.99);
      ringU[i] = clamp(pattern.across + Math.sin(a) * pattern.ra * wobble, -0.97, 0.97);
    }
    return {kind: "patch", t: pattern.t, across: pattern.across, rt: pattern.rt, ra: pattern.ra, color: onScreen(pattern.tone), sides, ringT, ringU};
  }
  if (pattern.kind === "band") {
    return {kind: "band", tStart: pattern.tStart, tEnd: pattern.tEnd, slant: pattern.slant, color: onScreen(pattern.tone)};
  }
  return {kind: "diamond", t: pattern.t, across: pattern.across, rt: pattern.rt, ra: pattern.ra, color: onScreen(pattern.tone), mirror: pattern.mirror === true};
}

function patternVertices(patterns: readonly BodyPattern[] | undefined): number {
  if (!patterns) return 0;
  let total = 0;
  for (const p of patterns) {
    if (p.kind === "patch") total += (p.sides ?? 12) * 3;
    else if (p.kind === "band") total += (BAND_U.length - 1) * 6;
    else total += 6 * (p.mirror ? 2 : 1);
  }
  return total;
}

function compile(art: SpeciesArt): CompiledSpecies {
  const tail = art.tail.layers.map((layer: MembraneArt): CompiledMembrane => ({
    shadow: layer.shadow === true,
    sides: [
      compileSide(layer.left, layer.root, layer.tip, art.tail.wave > 0),
      compileSide(layer.right ?? layer.left, layer.rightRoot ?? layer.root, layer.rightTip ?? layer.tip, art.tail.wave > 0),
    ],
  }));
  const fins = art.fins.map((fin): CompiledFin => ({
    art: fin, triangles: triangulate(fin.contour), color: onScreen(fin.tone),
    tipColor: fin.tipTone ? onScreen(fin.tipTone) : undefined,
    leadingColor: fin.leadingTone ? onScreen(fin.leadingTone) : undefined,
    edge: fin.edge ? onScreen(fin.edge.tone) : undefined,
    rootWidth: widthAt(art, fin.t) * fin.inset,
  }));
  const ridges = art.ridges.map((ridge): CompiledRidge => {
    const stations = ridge.contour.map(([t]) => t), from = Math.min(...stations);
    const maxAcross = Math.max(...ridge.contour.map(([, a]) => Math.abs(a)), 0.001);
    return {
      art: ridge, triangles: triangulate(ridge.contour), color: onScreen(ridge.tone),
      crestColor: ridge.crestTone ? onScreen(ridge.crestTone) : undefined,
      maxAcross, from, span: Math.max(...stations) - from,
    };
  });
  const marks = art.marks.map((mark): CompiledMark => ({
    art: mark, color: onScreen(mark.tone),
    rimColor: mark.rimTone ? onScreen(mark.rimTone) : undefined,
    glintColor: mark.glint ? onScreen(mark.glint) : undefined,
  }));
  const segments = art.stations.length - 1, bandCount = art.bands.length - 1;
  const sum = <T,>(items: readonly T[], count: (item: T) => number): number => items.reduce((total, item) => total + count(item), 0);
  const membraneVertices = sum(tail, layer => (layer.sides[0].triangles.length + layer.sides[1].triangles.length) * 3)
    + sum(fins, fin => fin.triangles.length * 6);
  const markShapeVertices = (items: readonly CompiledMark[]) => sum(items, ({art: mark}) =>
    (mark.sides * 3 + (mark.glint ? 6 : 0)) * (mark.mirror ? 2 : 1));
  const markShadowVertices = (items: readonly CompiledMark[]) => sum(items, ({art: mark}) =>
    mark.sides * 3 * (mark.mirror ? 2 : 1));
  const ridgeVertices = (items: readonly CompiledRidge[]) => sum(items, ridge => ridge.triangles.length * 3 * (ridge.art.mirror ? 2 : 1));
  const eyeVertices = 2 * art.eye.sides * 3 + (art.eye.glint ? 6 : 0);
  const patVertices = patternVertices(art.patterns?.(0));
  const bandRadial = Float32Array.from(art.bands, u => 1.07 - 0.3 * Math.pow(Math.abs(u), 1.45));
  const stationLong = Float32Array.from(art.stations, t => 0.96 + Math.sin(clamp(t, 0, 1) * Math.PI) * 0.08);
  const shadowLayers = tail.filter(layer => layer.shadow);
  const tailSides = tail.flatMap(layer => layer.sides);
  const waveFrom = Math.min(...tailSides.map(side => side.from));
  return {
    art, tail, fins, ridges, segments, bandCount, bandRadial, stationLong, waveFrom,
    waveSpan: Math.max(Math.max(...tailSides.map(side => side.to)) - waveFrom, 0.001),
    palette: art.palette.map(onScreen),
    glint: onScreen(art.glintTone),
    rayColor: onScreen(art.tail.rayTone),
    under: marks.filter(({art: mark}) => mark.under),
    over: marks.filter(({art: mark}) => !mark.under),
    lines: art.lines.map(line => ({from: line.from, to: line.to, color: onScreen(line.tone), mirror: line.mirror === true, rigid: line.rigid === true})),
    eye: onScreen(art.eye.pupil),
    mouth: art.mouth ? onScreen(art.mouth) : null,
    budget: {
      membranes: membraneVertices,
      shapes: membraneVertices + segments * bandCount * 6 + patVertices + ridgeVertices(ridges) + markShapeVertices(marks) + eyeVertices + (art.mouth ? 3 : 0),
      shadows: sum(shadowLayers, layer => (layer.sides[0].triangles.length + layer.sides[1].triangles.length) * 3)
        + sum(fins, fin => fin.triangles.length * 6) + segments * 12
        + ridgeVertices(ridges.filter(ridge => ridge.art.shadow)) + markShadowVertices(marks.filter(({art: mark}) => mark.shadow)),
      lines: sum(art.tail.rays, ray => ray.side ? 2 : 4) + sum(art.fins, fin => fin.edge ? 4 : 0) + sum(art.lines, line => line.mirror ? 4 : 2),
    },
  };
}

const compiled = new Map<SpineSpeciesId, CompiledSpecies>();
export function compiledSpecies(id: SpineSpeciesId): CompiledSpecies {
  let species = compiled.get(id);
  if (!species) compiled.set(id, species = compile(SPECIES_ART[id]));
  return species;
}

/** A fixed coat per fish slot: one palette index per body cell. */
export function speciesCoat(art: SpeciesArt, slot: number): Uint8Array {
  const paint = art.coat(slot);
  const segments = art.stations.length - 1, bands = art.bands.length - 1;
  const coat = new Uint8Array(segments * bands);
  for (let segment = 0; segment < segments; segment++) {
    const t = (art.stations[segment] + art.stations[segment + 1]) * 0.5;
    for (let band = 0; band < bands; band++) coat[segment * bands + band] = paint(t, (art.bands[band] + art.bands[band + 1]) * 0.5);
  }
  return coat;
}

/** Precomputes smooth per-vertex base RGB colors across stations and bands for one fish slot. */
function buildSmoothVertexColors(species: CompiledSpecies, coat: Uint8Array): Float32Array {
  const {art, palette, segments, bandCount} = species;
  const stationCount = art.stations.length, bandVerts = art.bands.length;
  const rgb = new Float32Array(stationCount * bandVerts * 3);
  for (let s = 0; s < stationCount; s++) {
    const s0 = Math.max(0, s - 1), s1 = Math.min(segments - 1, s);
    for (let b = 0; b < bandVerts; b++) {
      const b0 = Math.max(0, b - 1), b1 = Math.min(bandCount - 1, b);
      let r = 0, g = 0, bl = 0, n = 0;
      for (let seg = s0; seg <= s1; seg++) {
        for (let band = b0; band <= b1; band++) {
          const c = palette[coat[seg * bandCount + band]];
          r += c.r; g += c.g; bl += c.b; n++;
        }
      }
      const off = (s * bandVerts + b) * 3;
      rgb[off] = r / n; rgb[off + 1] = g / n; rgb[off + 2] = bl / n;
    }
  }
  return rgb;
}

interface FlockState {
  species: CompiledSpecies;
  coats: Uint8Array[];
  vertexColors: Float32Array[];
  patterns: (readonly CompiledPattern[])[];
  finOpen: Float32Array;
}

export class SpeciesRenderer {
  public readonly group = new THREE.Group();
  public readonly shadowGroup = new THREE.Group();
  private readonly shapes = new THREE.BufferGeometry();
  private readonly shadows = new THREE.BufferGeometry();
  private readonly lines = new THREE.BufferGeometry();
  // The default pond has none of these fish, so buffers start empty and grow on demand.
  private readonly shapeBatch = new SurfaceGeometryBatch(this.shapes, 9, true);
  private readonly shadowBatch = new SurfaceGeometryBatch(this.shadows, 9, true);
  private readonly lineBatch = new SurfaceGeometryBatch(this.lines, 6, true);
  private readonly states = new Map<SpineSpeciesId, FlockState>();
  private readonly orderFlock: number[] = [];
  private readonly orderFish: number[] = [];
  private readonly sample = {x: 0, y: 0, forwardX: 1, forwardY: 0};
  private readonly sample2 = {x: 0, y: 0, forwardX: 1, forwardY: 0};
  private readonly visualSpine = Array.from({length: 14}, () => ({x: 0, y: 0}));
  private readonly visualPose = {renderSpine: this.visualSpine, heading: 0, bodyLength: 24, turnBend: 0};
  private stationX = new Float32Array(16);
  private stationY = new Float32Array(16);
  private stationFX = new Float32Array(16);
  private stationFY = new Float32Array(16);
  private stationFacing = new Float32Array(16);
  private bodyShadeR = new Float32Array(128);
  private bodyShadeG = new Float32Array(128);
  private bodyShadeB = new Float32Array(128);
  private ringX = new Float32Array(16);
  private ringY = new Float32Array(16);
  private ringR = new Float32Array(16);
  private ringG = new Float32Array(16);
  private ringB = new Float32Array(16);
  private readonly bandLeadX = new Float32Array(BAND_U.length);
  private readonly bandLeadY = new Float32Array(BAND_U.length);
  private readonly bandLeadR = new Float32Array(BAND_U.length);
  private readonly bandLeadG = new Float32Array(BAND_U.length);
  private readonly bandLeadB = new Float32Array(BAND_U.length);
  private readonly bandTrailX = new Float32Array(BAND_U.length);
  private readonly bandTrailY = new Float32Array(BAND_U.length);
  private readonly bandTrailR = new Float32Array(BAND_U.length);
  private readonly bandTrailG = new Float32Array(BAND_U.length);
  private readonly bandTrailB = new Float32Array(BAND_U.length);
  private readonly color = new THREE.Color();
  private readonly colorB = new THREE.Color();
  private readonly colorC = new THREE.Color();
  private readonly colorD = new THREE.Color();
  private readonly lineColor = new THREE.Color();
  private readonly shadowColor = new THREE.Color();
  private sunX = -0.58;
  private sunY = -0.82;
  private shimmer = 1;
  private shadowX = 0;
  private shadowY = 0;
  private shadowScale = 1;
  private lastTime = -1;

  public constructor(meshOrder: number, lineOrder: number, name: string) {
    this.shapes.name = `${name} bodies and fins`;
    this.shadows.name = `${name} shadows`;
    this.lines.name = `${name} fin rays`;
    const material = new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false});
    const lineMaterial = new THREE.LineBasicMaterial({vertexColors: true, depthTest: false, depthWrite: false, toneMapped: false});
    const shadowMaterial = new THREE.ShaderMaterial({
      uniforms: {uColor: {value: new THREE.Color(0x163c32)}, uOpacity: {value: 0.28}},
      vertexColors: true, transparent: true, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: "varying float vStrength; void main(){vStrength=color.r;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
      fragmentShader: "uniform vec3 uColor;uniform float uOpacity;varying float vStrength;void main(){gl_FragColor=vec4(uColor,uOpacity*vStrength);}",
    });
    const mesh = new THREE.Mesh(this.shapes, material);
    const rays = new THREE.LineSegments(this.lines, lineMaterial);
    const shadow = new THREE.Mesh(this.shadows, shadowMaterial);
    mesh.frustumCulled = rays.frustumCulled = shadow.frustumCulled = false;
    mesh.renderOrder = meshOrder; rays.renderOrder = lineOrder;
    this.group.add(mesh, rays); this.shadowGroup.add(shadow);
    this.setVisible(false);
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
    this.shadowGroup.visible = visible;
  }

  private state(flock: SpeciesFlock): FlockState {
    let state = this.states.get(flock.id);
    if (!state) {
      const species = compiledSpecies(flock.id);
      state = {species, coats: [], vertexColors: [], patterns: [], finOpen: new Float32Array(0)};
      this.states.set(flock.id, state);
    }
    while (state.coats.length < flock.bodies.length) {
      const slot = state.coats.length;
      const coat = speciesCoat(state.species.art, slot);
      state.coats.push(coat);
      state.vertexColors.push(buildSmoothVertexColors(state.species, coat));
      state.patterns.push((state.species.art.patterns?.(slot) ?? []).map(compilePattern));
    }
    if (state.finOpen.length < flock.bodies.length * 2) state.finOpen = new Float32Array(flock.bodies.length * 2).fill(0.3);
    return state;
  }

  public update(flocks: readonly SpeciesFlock[], weather?: Readonly<SurfaceWeather>, time?: number): void {
    let total = 0, shapes = 0, shadows = 0, lines = 0;
    this.orderFlock.length = 0; this.orderFish.length = 0;
    for (let flock = 0; flock < flocks.length; flock++) {
      const count = flocks[flock].visibleFish;
      if (count === 0) continue;
      const {budget} = this.state(flocks[flock]).species;
      total += count;
      shapes += budget.shapes * count; shadows += budget.shadows * count; lines += budget.lines * count;
      for (let fish = 0; fish < count; fish++) { this.orderFlock.push(flock); this.orderFish.push(fish); }
    }
    this.setVisible(total > 0);
    if (total === 0) { this.lastTime = time ?? this.lastTime; return; }
    this.shapeBatch.reserve(shapes * 3); this.shadowBatch.reserve(shadows * 3); this.lineBatch.reserve(lines * 3);
    const dt = time === undefined || this.lastTime < 0 ? 1 / 60 : clamp(time - this.lastTime, 0, 0.1);
    if (time !== undefined) this.lastTime = time;
    this.shapeBatch.reset(); this.shadowBatch.reset(); this.lineBatch.reset();
    this.sunX = weather?.lightDirection.x ?? -0.58;
    this.sunY = -(weather?.lightDirection.y ?? 0.82);
    this.shimmer = clamp(weather?.shadowScale ?? 1, 0, 1);
    // Deepest first, across species, so a shallower fish passes over a deeper one.
    for (let i = 1; i < total; i++) {
      const flock = this.orderFlock[i], fish = this.orderFish[i];
      const depth = flocks[flock].bodies[fish].depth;
      let j = i;
      while (j > 0 && flocks[this.orderFlock[j - 1]].bodies[this.orderFish[j - 1]].depth < depth) {
        this.orderFlock[j] = this.orderFlock[j - 1]; this.orderFish[j] = this.orderFish[j - 1]; j--;
      }
      this.orderFlock[j] = flock; this.orderFish[j] = fish;
    }
    for (let i = 0; i < total; i++) {
      const flock = flocks[this.orderFlock[i]];
      this.drawFish(flock.bodies[this.orderFish[i]], this.states.get(flock.id)!, this.orderFish[i], dt, weather);
    }
    this.shapeBatch.commit(); this.shadowBatch.commit(); this.lineBatch.commit();
  }

  /**
   * Builds a render-only spine pose without mutating the shared Koi simulation state.
   * Keeps cartilaginous rostrums (paddlefish, sterlet) straight and plump goldfish
   * torsos (ranchu, panda butterfly, bubble eye) rounded during tight turns.
   */
  private prepareVisualPose(fish: SpeciesBody, art: SpeciesArt): typeof this.visualPose | SpeciesBody {
    const rigid = art.rigidHead ?? 0;
    const stiff = art.torsoStiffness ?? 0;
    if (rigid <= 0 && stiff <= 0) return fish;
    const src = fish.renderSpine, nodes = src.length, last = nodes - 1;
    while (this.visualSpine.length < nodes) this.visualSpine.push({x: 0, y: 0});
    this.visualPose.heading = fish.heading;
    this.visualPose.bodyLength = fish.bodyLength;
    this.visualPose.turnBend = fish.turnBend;

    if (rigid > 0) {
      sampleSwimSpine(fish, rigid, this.sample);
      sampleSwimSpine(fish, Math.min(0.95, rigid + 0.14), this.sample2);
      let fx = this.sample.x - this.sample2.x, fy = this.sample.y - this.sample2.y;
      const mag = Math.hypot(fx, fy);
      if (mag > 0.0001) { fx /= mag; fy /= mag; }
      else { fx = Math.cos(fish.heading); fy = Math.sin(fish.heading); }
      const ax = this.sample.x, ay = this.sample.y, len = fish.bodyLength;
      const blendEnd = Math.min(0.95, rigid + 0.24);
      const rigidIdx = Math.ceil(rigid * last);
      for (let i = 0; i < nodes; i++) {
        const t = i / last, out = this.visualSpine[i];
        const rx = ax + fx * (rigid - t) * len, ry = ay + fy * (rigid - t) * len;
        if (t <= rigid) {
          out.x = rx; out.y = ry;
        } else if (t < blendEnd) {
          const w = smoothstep(rigid, blendEnd, t);
          out.x = rx + (src[i].x - rx) * w;
          out.y = ry + (src[i].y - ry) * w;
        } else {
          out.x = src[i].x; out.y = src[i].y;
        }
      }
      // Smooth interior trailing nodes so sharp scatters curve gracefully without waist kinks.
      const spacing = len / last;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = Math.max(2, rigidIdx + 1); i < last; i++) {
          const prev = this.visualSpine[i - 1], cur = this.visualSpine[i], next = this.visualSpine[i + 1];
          cur.x = cur.x * 0.56 + (prev.x + next.x) * 0.22;
          cur.y = cur.y * 0.56 + (prev.y + next.y) * 0.22;
        }
        // Re-enforce uniform spacing behind the rigid collar so the body never shrinks.
        for (let i = Math.max(1, rigidIdx + 1); i < nodes; i++) {
          const prev = this.visualSpine[i - 1], cur = this.visualSpine[i];
          const dx = cur.x - prev.x, dy = cur.y - prev.y, d = Math.hypot(dx, dy);
          if (d > 0.0001) { cur.x = prev.x + dx / d * spacing; cur.y = prev.y + dy / d * spacing; }
        }
      }
      return this.visualPose;
    }

    // Plump goldfish torso stiffness: keep front half rounded while rear peduncle wags freely.
    const p0 = src[0], pRef = src[Math.min(last, 4)];
    let fx = p0.x - pRef.x, fy = p0.y - pRef.y;
    const mag = Math.hypot(fx, fy);
    if (mag > 0.0001) { fx /= mag; fy /= mag; }
    else { fx = Math.cos(fish.heading); fy = Math.sin(fish.heading); }
    const len = fish.bodyLength;
    for (let i = 0; i < nodes; i++) {
      const t = i / last, out = this.visualSpine[i];
      const w = stiff * (1 - smoothstep(0.16, 0.72, t));
      const rx = p0.x - fx * t * len, ry = p0.y - fy * t * len;
      out.x = src[i].x + (rx - src[i].x) * w;
      out.y = src[i].y + (ry - src[i].y) * w;
    }
    return this.visualPose;
  }

  private drawFish(fish: SpeciesBody, state: FlockState, slot: number, dt: number, weather?: Readonly<SurfaceWeather>): void {
    const {species} = state, {art} = species;
    buildRenderSpine(fish);
    const pose = this.prepareVisualPose(fish, art);
    if (art.stations.length > this.stationX.length) {
      const size = art.stations.length;
      this.stationX = new Float32Array(size); this.stationY = new Float32Array(size);
      this.stationFX = new Float32Array(size); this.stationFY = new Float32Array(size);
      this.stationFacing = new Float32Array(size);
    }
    for (let i = 0; i < art.stations.length; i++) {
      sampleSwimSpine(pose, art.stations[i], this.sample);
      this.stationX[i] = this.sample.x; this.stationY[i] = this.sample.y;
      this.stationFX[i] = this.sample.forwardX; this.stationFY[i] = this.sample.forwardY;
      this.stationFacing[i] = -this.sample.forwardY * this.sunX + this.sample.forwardX * this.sunY;
    }
    // The same light and shadow rules as the other medium fish.
    this.shadowScale = 0.98 - fish.depth * 0.12;
    this.shadowX = -(weather?.lightDirection.x ?? -0.58) * (3 + fish.depth * 7) * (weather?.shadowScale ?? 1);
    this.shadowY = (weather?.lightDirection.y ?? 0.82) * (3 + fish.depth * 7) * (weather?.shadowScale ?? 1);
    this.shadowColor.setRGB(0.85 - fish.depth * 0.65, 0, 0);

    this.drawTail(fish, pose, species);
    const gulp = Math.sin(Math.PI * clamp(fish.gulpAnimation / Math.max(FISH.feeding.animationDurationSeconds, 0.001), 0, 1));
    this.drawFins(fish, pose, species, state.finOpen, slot, gulp, dt);
    this.drawMarks(fish, pose, species.under, slot, gulp);
    this.drawBody(fish, species, state.vertexColors[slot], gulp);
    this.drawPatterns(fish, pose, species, state.patterns[slot]);
    this.drawRidges(fish, pose, species, slot);
    this.drawMarks(fish, pose, species.over, slot, gulp);
    this.drawLines(fish, pose, species);
    this.drawEyes(fish, pose, species);
    if (species.mouth) this.drawMouth(fish, species.mouth, gulp);
  }

  // Every caudal fin runs on the same functions as the platinum longfin: one anchor
  // tangent, the shared opening and flex clocks. Only its outline and colors differ.
  private drawTail(fish: SpeciesBody, pose: typeof this.visualPose | SpeciesBody, species: CompiledSpecies): void {
    const {tail} = species.art;
    const opening = longTailOpening(fish), flex = longTailFlex(fish) * tail.flex;
    for (const layer of species.tail) {
      for (let side = 0; side < 2; side++) {
        const sign = side === 0 ? -1 : 1, part = layer.sides[side];
        const span = Math.max(part.to - part.from, 0.001);
        for (const triangle of part.triangles) {
          for (const vertex of triangle) {
            const point = part.contour[vertex], t = point[0], width = point[1];
            const along = clamp((t - part.from) / span, 0, 1);
            this.color.copy(part.root).lerp(part.tip, along);
            this.tint(this.color, fish.depth);
            this.color.lerp(WATER_TINT, along * along * 0.2);
            membranePoint(pose, LONG_TAIL_ANCHOR, t, width * sign * opening, flex + this.tailWave(fish, species, t), this.sample);
            this.point(this.shapeBatch, fish, this.sample.x, this.sample.y, this.color, false);
            if (layer.shadow) this.point(this.shadowBatch, fish, this.sample.x, this.sample.y, this.shadowColor, true);
          }
        }
      }
    }
    this.lineColor.copy(species.rayColor); this.tint(this.lineColor, fish.depth);
    for (const ray of tail.rays) {
      for (const sign of RAY_SIDES[ray.side ?? "both"]) {
        this.rayPoint(fish, pose, species, ray.from, sign, opening, flex);
        this.rayPoint(fish, pose, species, ray.to, sign, opening, flex);
      }
    }
  }

  private rayPoint(fish: SpeciesBody, pose: typeof this.visualPose | SpeciesBody, species: CompiledSpecies, point: Vertex, sign: number, opening: number, flex: number): void {
    membranePoint(pose, LONG_TAIL_ANCHOR, point[0], point[1] * sign * opening, flex + this.tailWave(fish, species, point[0]), this.sample);
    this.point(this.lineBatch, fish, this.sample.x, this.sample.y, this.lineColor, false);
  }

  // The koi's ribbon tail, expressed as flex: a wave running off the fin that also
  // follows the turn, so a long fin curves with the body instead of staying a blade.
  private tailWave(fish: SpeciesBody, species: CompiledSpecies, t: number): number {
    const amount = species.art.tail.wave;
    if (amount === 0) return 0;
    const along = clamp((t - species.waveFrom) / species.waveSpan, 0, 1);
    return amount * (Math.sin(fish.swimPhase - 1.3 - along * 2.4) * 0.08 * (0.2 + fish.tailEffort) * along + fish.turnBend * 0.12 * along);
  }

  // Pectorals scull alternately: tucked while cruising, rowing at rest, and the fin on
  // the inside of a turn opens as a brake. Each is a membrane on one tangent, so it
  // can never fold inside out however sharply the fish turns.
  private drawFins(fish: SpeciesBody, pose: typeof this.visualPose | SpeciesBody, species: CompiledSpecies, finOpen: Float32Array, slot: number, gulp: number, dt: number): void {
    const rest = fish.state === SwimState.Hover ? 1 : fish.state === SwimState.Pivot ? 0.85
      : fish.state === SwimState.Burst ? 0 : fish.state === SwimState.Coast ? 0.36 : 0.22;
    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? -1 : 1;
      const target = clamp(rest + gulp * 0.45 + clamp(fish.angularVelocity * sign * 0.42, 0, 0.6), 0, 1);
      const index = slot * 2 + side;
      finOpen[index] += (target - finOpen[index]) * (1 - Math.exp(-7 * dt));
      const open = finOpen[index];
      const scull = Math.sin(fish.finPhase + side * Math.PI) * (0.1 + open * 0.42);
      const flex = Math.sin(fish.finPhase) * 0.035;
      for (const fin of species.fins) {
        const {art} = fin;
        const angle = clamp(art.rest + open * art.spread + scull * art.scull, 0.2, 1.5);
        const cosine = Math.cos(angle), sine = Math.sin(angle);
        for (const triangle of fin.triangles) {
          for (const vertex of triangle) {
            const pt = art.contour[vertex], along = clamp(pt[0], 0, 1);
            this.color.copy(fin.color);
            if (fin.tipColor) this.color.lerp(fin.tipColor, along);
            if (fin.leadingColor && pt[1] > 0.22 && pt[0] > 0.25) {
              this.color.lerp(fin.leadingColor, clamp((pt[1] - 0.2) * 3.5, 0, 0.85));
            }
            this.tint(this.color, fish.depth);
            this.color.lerp(WATER_TINT, 0.08 + along * along * 0.16);
            this.finPoint(pose, fin, vertex, cosine, sine, sign, flex);
            this.point(this.shapeBatch, fish, this.sample.x, this.sample.y, this.color, false);
            this.point(this.shadowBatch, fish, this.sample.x, this.sample.y, this.shadowColor, true);
          }
        }
        if (art.edge && fin.edge) {
          this.lineColor.copy(fin.edge); this.tint(this.lineColor, fish.depth);
          this.finPoint(pose, fin, art.edge.from, cosine, sine, sign, flex);
          this.point(this.lineBatch, fish, this.sample.x, this.sample.y, this.lineColor, false);
          this.finPoint(pose, fin, art.edge.to, cosine, sine, sign, flex);
          this.point(this.lineBatch, fish, this.sample.x, this.sample.y, this.lineColor, false);
        }
      }
    }
  }

  /** A rigid sweep around the fin's root, in its own coordinates, on one tangent. */
  private finPoint(pose: typeof this.visualPose | SpeciesBody, fin: CompiledFin, vertex: number, cosine: number, sine: number, sign: number, flex: number): void {
    const {art} = fin, point = art.contour[vertex], u = point[0], v = point[1];
    const t = art.t + (u * cosine - v * sine) * art.reach;
    const width = fin.rootWidth + (u * sine + v * cosine) * art.reach;
    membranePoint(pose, art.t, t, width * sign, flex, this.sample);
  }

  /** Smooth volumetric shading shared across body vertices and smooth pattern overlays. */
  private shadeSurface(out: THREE.Color, r: number, g: number, b: number, t: number, across: number, facing: number, fish: SpeciesBody, species: CompiledSpecies): void {
    const longShade = 0.96 + Math.sin(clamp(t, 0, 1) * Math.PI) * 0.08;
    const radial = 1.07 - 0.3 * Math.pow(Math.abs(across), 1.45);
    const lit = clamp(across * facing, -1, 1);
    const shade = (radial + lit * 0.17) * longShade;
    out.setRGB(r * shade, g * shade, b * shade);
    const wave = Math.sin(t * 10.5 - fish.swimPhase * 0.55);
    if (wave > 0.72 && lit > 0) {
      const glint = (wave - 0.72) / 0.28 * this.shimmer * species.art.shimmer;
      if (glint > 0) out.lerp(species.glint, glint * 0.42);
    }
    this.tint(out, fish.depth);
  }

  private drawBody(fish: SpeciesBody, species: CompiledSpecies, vertexRGB: Float32Array, gulp: number): void {
    const {art, segments, bandCount, bandRadial, stationLong} = species, {bands, stations, widths} = art, length = fish.bodyLength;
    const stationCount = stations.length, bandVerts = bands.length;
    const needed = stationCount * bandVerts;
    if (needed > this.bodyShadeR.length) {
      this.bodyShadeR = new Float32Array(needed);
      this.bodyShadeG = new Float32Array(needed);
      this.bodyShadeB = new Float32Array(needed);
    }
    const depth = fish.depth, waterMix = depth * 0.38, depthMul = 1 - depth * 0.3;
    const wtR = WATER_TINT.r, wtG = WATER_TINT.g, wtB = WATER_TINT.b;
    const glR = species.glint.r, glG = species.glint.g, glB = species.glint.b;
    const shimmerScale = this.shimmer * art.shimmer;
    for (let s = 0; s < stationCount; s++) {
      const t = stations[s], longShade = stationLong[s], facing = this.stationFacing[s];
      const wave = Math.sin(t * 10.5 - fish.swimPhase * 0.55);
      const glintMix = wave > 0.72 ? (wave - 0.72) / 0.28 * shimmerScale * 0.42 : 0;
      const rowBase = s * bandVerts;
      for (let b = 0; b < bandVerts; b++) {
        const idx = rowBase + b, off = idx * 3;
        const lit = clamp(bands[b] * facing, -1, 1);
        const shade = (bandRadial[b] + lit * 0.17) * longShade;
        let r = vertexRGB[off] * shade, g = vertexRGB[off + 1] * shade, bl = vertexRGB[off + 2] * shade;
        if (glintMix > 0 && lit > 0) {
          r += (glR - r) * glintMix; g += (glG - g) * glintMix; bl += (glB - bl) * glintMix;
        }
        this.bodyShadeR[idx] = (r + (wtR - r) * waterMix) * depthMul;
        this.bodyShadeG[idx] = (g + (wtG - g) * waterMix) * depthMul;
        this.bodyShadeB[idx] = (bl + (wtB - bl) * waterMix) * depthMul;
      }
    }
    const swell = species.mouth ? gulp * 0.3 : 0;
    for (let segment = 0; segment < segments; segment++) {
      const widthA = widths[segment] * length * (segment < 2 ? 1 + swell : 1);
      const widthB = widths[segment + 1] * length * (segment + 1 < 2 ? 1 + swell : 1);
      const rowA = segment * bandVerts, rowB = rowA + bandVerts;
      for (let band = 0; band < bandCount; band++) {
        const u0 = bands[band], u1 = bands[band + 1];
        const iA0 = rowA + band, iA1 = iA0 + 1, iB0 = rowB + band, iB1 = iB0 + 1;
        this.color.setRGB(this.bodyShadeR[iA0], this.bodyShadeG[iA0], this.bodyShadeB[iA0]);
        this.colorB.setRGB(this.bodyShadeR[iA1], this.bodyShadeG[iA1], this.bodyShadeB[iA1]);
        this.colorC.setRGB(this.bodyShadeR[iB1], this.bodyShadeG[iB1], this.bodyShadeB[iB1]);
        this.colorD.setRGB(this.bodyShadeR[iB0], this.bodyShadeG[iB0], this.bodyShadeB[iB0]);
        this.bodyPoint(this.shapeBatch, fish, segment, u0 * widthA, this.color, false);
        this.bodyPoint(this.shapeBatch, fish, segment, u1 * widthA, this.colorB, false);
        this.bodyPoint(this.shapeBatch, fish, segment + 1, u1 * widthB, this.colorC, false);
        this.bodyPoint(this.shapeBatch, fish, segment, u0 * widthA, this.color, false);
        this.bodyPoint(this.shapeBatch, fish, segment + 1, u1 * widthB, this.colorC, false);
        this.bodyPoint(this.shapeBatch, fish, segment + 1, u0 * widthB, this.colorD, false);
      }
      for (let side = 0; side < 2; side++) {
        const sign = side === 0 ? -1 : 1;
        this.bodyPoint(this.shadowBatch, fish, segment, 0, this.shadowColor, true);
        this.bodyPoint(this.shadowBatch, fish, segment, sign * widthA, this.shadowColor, true);
        this.bodyPoint(this.shadowBatch, fish, segment + 1, sign * widthB, this.shadowColor, true);
        this.bodyPoint(this.shadowBatch, fish, segment, 0, this.shadowColor, true);
        this.bodyPoint(this.shadowBatch, fish, segment + 1, sign * widthB, this.shadowColor, true);
        this.bodyPoint(this.shadowBatch, fish, segment + 1, 0, this.shadowColor, true);
      }
    }
  }

  private drawPatterns(fish: SpeciesBody, pose: typeof this.visualPose | SpeciesBody, species: CompiledSpecies, patterns: readonly CompiledPattern[]): void {
    if (patterns.length === 0) return;
    const {art} = species, length = fish.bodyLength;
    for (const pattern of patterns) {
      const {r, g, b} = pattern.color;
      if (pattern.kind === "patch") {
        const sides = pattern.sides;
        if (sides > this.ringX.length) {
          this.ringX = new Float32Array(sides); this.ringY = new Float32Array(sides);
          this.ringR = new Float32Array(sides); this.ringG = new Float32Array(sides); this.ringB = new Float32Array(sides);
        }
        sampleSwimSpine(pose, pattern.t, this.sample);
        const wCenter = widthAt(art, pattern.t) * length;
        const cx = this.sample.x - this.sample.forwardY * pattern.across * wCenter;
        const cy = this.sample.y + this.sample.forwardX * pattern.across * wCenter;
        const cFacing = -this.sample.forwardY * this.sunX + this.sample.forwardX * this.sunY;
        this.shadeSurface(this.color, r, g, b, pattern.t, pattern.across, cFacing, fish, species);
        for (let i = 0; i < sides; i++) {
          const tA = pattern.ringT[i], uA = pattern.ringU[i];
          sampleSwimSpine(pose, tA, this.sample);
          const wA = widthAt(art, tA) * length;
          this.ringX[i] = this.sample.x - this.sample.forwardY * uA * wA;
          this.ringY[i] = this.sample.y + this.sample.forwardX * uA * wA;
          this.shadeSurface(this.colorB, r, g, b, tA, uA, -this.sample.forwardY * this.sunX + this.sample.forwardX * this.sunY, fish, species);
          this.ringR[i] = this.colorB.r; this.ringG[i] = this.colorB.g; this.ringB[i] = this.colorB.b;
        }
        for (let i = 0; i < sides; i++) {
          const j = i + 1 < sides ? i + 1 : 0;
          this.colorB.setRGB(this.ringR[i], this.ringG[i], this.ringB[i]);
          this.colorC.setRGB(this.ringR[j], this.ringG[j], this.ringB[j]);
          this.point(this.shapeBatch, fish, cx, cy, this.color, false);
          this.point(this.shapeBatch, fish, this.ringX[i], this.ringY[i], this.colorB, false);
          this.point(this.shapeBatch, fish, this.ringX[j], this.ringY[j], this.colorC, false);
        }
      } else if (pattern.kind === "band") {
        for (let i = 0; i < BAND_U.length; i++) {
          const u = BAND_U[i], shift = Math.abs(u) * pattern.slant;
          const tA = clamp(pattern.tStart + shift, 0.01, 0.99);
          const tB = clamp(pattern.tEnd + shift, 0.01, 0.99);
          sampleSwimSpine(pose, tA, this.sample);
          const wA = widthAt(art, tA) * length * u;
          this.bandLeadX[i] = this.sample.x - this.sample.forwardY * wA;
          this.bandLeadY[i] = this.sample.y + this.sample.forwardX * wA;
          this.shadeSurface(this.color, r, g, b, tA, u, -this.sample.forwardY * this.sunX + this.sample.forwardX * this.sunY, fish, species);
          this.bandLeadR[i] = this.color.r; this.bandLeadG[i] = this.color.g; this.bandLeadB[i] = this.color.b;

          sampleSwimSpine(pose, tB, this.sample);
          const wB = widthAt(art, tB) * length * u;
          this.bandTrailX[i] = this.sample.x - this.sample.forwardY * wB;
          this.bandTrailY[i] = this.sample.y + this.sample.forwardX * wB;
          this.shadeSurface(this.color, r, g, b, tB, u, -this.sample.forwardY * this.sunX + this.sample.forwardX * this.sunY, fish, species);
          this.bandTrailR[i] = this.color.r; this.bandTrailG[i] = this.color.g; this.bandTrailB[i] = this.color.b;
        }
        for (let i = 0; i < BAND_U.length - 1; i++) {
          const j = i + 1;
          this.color.setRGB(this.bandLeadR[i], this.bandLeadG[i], this.bandLeadB[i]);
          this.colorB.setRGB(this.bandLeadR[j], this.bandLeadG[j], this.bandLeadB[j]);
          this.colorC.setRGB(this.bandTrailR[j], this.bandTrailG[j], this.bandTrailB[j]);
          this.colorD.setRGB(this.bandTrailR[i], this.bandTrailG[i], this.bandTrailB[i]);
          this.point(this.shapeBatch, fish, this.bandLeadX[i], this.bandLeadY[i], this.color, false);
          this.point(this.shapeBatch, fish, this.bandLeadX[j], this.bandLeadY[j], this.colorB, false);
          this.point(this.shapeBatch, fish, this.bandTrailX[j], this.bandTrailY[j], this.colorC, false);
          this.point(this.shapeBatch, fish, this.bandLeadX[i], this.bandLeadY[i], this.color, false);
          this.point(this.shapeBatch, fish, this.bandTrailX[j], this.bandTrailY[j], this.colorC, false);
          this.point(this.shapeBatch, fish, this.bandTrailX[i], this.bandTrailY[i], this.colorD, false);
        }
      } else {
        sampleSwimSpine(pose, pattern.t, this.sample);
        const {x, y, forwardX, forwardY} = this.sample;
        const localW = widthAt(art, pattern.t) * length;
        const rt = pattern.rt * length, ra = pattern.ra * localW;
        const facing = -forwardY * this.sunX + forwardX * this.sunY;
        for (const sign of pattern.mirror ? BOTH_SIDES : ONE_SIDE) {
          const u = pattern.across * sign;
          const cx = x - forwardY * u * localW, cy = y + forwardX * u * localW;
          this.shadeSurface(this.color, r, g, b, pattern.t, u, facing, fish, species);
          const fx = forwardX * rt, fy = forwardY * rt;
          const nx = -forwardY * ra, ny = forwardX * ra;
          this.point(this.shapeBatch, fish, cx + fx, cy + fy, this.color, false);
          this.point(this.shapeBatch, fish, cx + nx, cy + ny, this.color, false);
          this.point(this.shapeBatch, fish, cx - fx, cy - fy, this.color, false);
          this.point(this.shapeBatch, fish, cx + fx, cy + fy, this.color, false);
          this.point(this.shapeBatch, fish, cx - fx, cy - fy, this.color, false);
          this.point(this.shapeBatch, fish, cx - nx, cy - ny, this.color, false);
        }
      }
    }
  }

  private drawRidges(fish: SpeciesBody, pose: typeof this.visualPose | SpeciesBody, species: CompiledSpecies, slot: number): void {
    if (species.ridges.length === 0) return;
    const stroke = Math.sin(fish.swimPhase - 2);
    // A tall fin seen from above leans with the stroke and away from a turn, and each
    // fish rests a little to its own side, so the blade never collapses to a line.
    const lean = clamp((slot % 2 === 0 ? 0.26 : -0.26) + stroke * (0.28 + fish.tailEffort * 0.22) - fish.turnBend * 0.42, -0.88, 0.88);
    for (const ridge of species.ridges) {
      for (const sign of ridge.art.mirror ? BOTH_SIDES : ONE_SIDE) {
        for (const triangle of ridge.triangles) {
          for (const vertex of triangle) {
            const point = ridge.art.contour[vertex], t = point[0], across = point[1];
            const rear = ridge.span > 0 ? (t - ridge.from) / ridge.span : 0;
            const sway = stroke * ridge.art.sway * rear * 1.7;
            const reach = ridge.art.lean ? across * lean + Math.sign(across) * 0.007 : across;
            const crest = clamp(Math.abs(across) / ridge.maxAcross, 0, 1);
            this.color.copy(ridge.color);
            if (ridge.crestColor) this.color.lerp(ridge.crestColor, crest);
            this.tint(this.color, fish.depth);
            if (ridge.art.lean) this.color.lerp(WATER_TINT, crest * 0.1);
            sampleSwimSpine(pose, t, this.sample);
            const out = (reach * sign + sway) * fish.bodyLength;
            const x = this.sample.x - this.sample.forwardY * out, y = this.sample.y + this.sample.forwardX * out;
            this.point(this.shapeBatch, fish, x, y, this.color, false);
            if (ridge.art.shadow) this.point(this.shadowBatch, fish, x, y, this.shadowColor, true);
          }
        }
      }
    }
  }

  private drawMarks(fish: SpeciesBody, pose: typeof this.visualPose | SpeciesBody, marks: readonly CompiledMark[], slot: number, gulp: number): void {
    const length = fish.bodyLength;
    for (const {art: mark, color, rimColor, glintColor} of marks) {
      for (const sign of mark.mirror ? BOTH_SIDES : ONE_SIDE) {
        // Fluid sacs swell with a gulp, breathe with the stroke, and lag behind a turn.
        const jiggle = mark.jiggle ?? 0;
        const breathe = 1 + jiggle * (Math.sin(fish.swimPhase * 0.5 + slot * 1.7 + sign * 0.7) * 0.055 + gulp * 0.05);
        const lag = jiggle * clamp(fish.angularVelocity, -2.9, 2.9) * 0.012;
        sampleSwimSpine(pose, mark.t, this.sample);
        const {x, y, forwardX, forwardY} = this.sample;
        const out = (mark.across * sign - lag) * length;
        const cx = x - forwardY * out, cy = y + forwardX * out;
        const rt = mark.length * length * breathe, ra = mark.width * length * breathe;
        this.color.copy(color).multiplyScalar(rimColor ? 1.04 : 1);
        this.tint(this.color, fish.depth);
        for (let i = 0; i < mark.sides; i++) {
          const a = i / mark.sides * Math.PI * 2, b = (i + 1) / mark.sides * Math.PI * 2;
          const dxA = forwardX * Math.cos(a) - forwardY * Math.sin(a);
          const dyA = forwardY * Math.cos(a) + forwardX * Math.sin(a);
          const dxB = forwardX * Math.cos(b) - forwardY * Math.sin(b);
          const dyB = forwardY * Math.cos(b) + forwardX * Math.sin(b);
          const ax = cx + forwardX * Math.cos(a) * rt - forwardY * Math.sin(a) * ra;
          const ay = cy + forwardY * Math.cos(a) * rt + forwardX * Math.sin(a) * ra;
          const bx = cx + forwardX * Math.cos(b) * rt - forwardY * Math.sin(b) * ra;
          const by = cy + forwardY * Math.cos(b) * rt + forwardX * Math.sin(b) * ra;
          if (rimColor) {
            const litA = 1 + clamp(dxA * this.sunX + dyA * this.sunY, -1, 1) * 0.14;
            const litB = 1 + clamp(dxB * this.sunX + dyB * this.sunY, -1, 1) * 0.14;
            this.colorB.copy(rimColor).multiplyScalar(litA); this.tint(this.colorB, fish.depth);
            this.colorC.copy(rimColor).multiplyScalar(litB); this.tint(this.colorC, fish.depth);
          } else {
            this.colorB.copy(this.color); this.colorC.copy(this.color);
          }
          this.point(this.shapeBatch, fish, cx, cy, this.color, false);
          this.point(this.shapeBatch, fish, ax, ay, this.colorB, false);
          this.point(this.shapeBatch, fish, bx, by, this.colorC, false);
          if (mark.shadow) {
            this.point(this.shadowBatch, fish, cx, cy, this.shadowColor, true);
            this.point(this.shadowBatch, fish, ax, ay, this.shadowColor, true);
            this.point(this.shadowBatch, fish, bx, by, this.shadowColor, true);
          }
        }
        if (glintColor) {
          this.colorD.copy(glintColor);
          this.tint(this.colorD, fish.depth * 0.7);
          const gx = cx + this.sunX * ra * 0.34, gy = cy + this.sunY * ra * 0.34;
          const gr = Math.max(0.65, Math.min(rt, ra) * 0.34);
          this.point(this.shapeBatch, fish, gx, gy - gr, this.colorD, false);
          this.point(this.shapeBatch, fish, gx + gr, gy, this.colorD, false);
          this.point(this.shapeBatch, fish, gx, gy + gr, this.colorD, false);
          this.point(this.shapeBatch, fish, gx, gy - gr, this.colorD, false);
          this.point(this.shapeBatch, fish, gx, gy + gr, this.colorD, false);
          this.point(this.shapeBatch, fish, gx - gr, gy, this.colorD, false);
        }
      }
    }
  }

  private drawLines(fish: SpeciesBody, pose: typeof this.visualPose | SpeciesBody, species: CompiledSpecies): void {
    for (const line of species.lines) {
      this.lineColor.copy(line.color); this.tint(this.lineColor, fish.depth);
      for (const sign of line.mirror ? BOTH_SIDES : ONE_SIDE) {
        this.linePoint(fish, pose, line.from[0], line.from, line.rigid, sign);
        this.linePoint(fish, pose, line.from[0], line.to, line.rigid, sign);
      }
    }
  }

  private linePoint(fish: SpeciesBody, pose: typeof this.visualPose | SpeciesBody, anchor: number, point: Vertex, rigid: boolean, sign: number): void {
    if (rigid) {
      membranePoint(pose, anchor, point[0], point[1] * sign, 0, this.sample);
      this.point(this.lineBatch, fish, this.sample.x, this.sample.y, this.lineColor, false);
    } else {
      sampleSwimSpine(pose, point[0], this.sample);
      const out = point[1] * sign * fish.bodyLength;
      this.point(this.lineBatch, fish, this.sample.x - this.sample.forwardY * out, this.sample.y + this.sample.forwardX * out, this.lineColor, false);
    }
  }

  private drawEyes(fish: SpeciesBody, pose: typeof this.visualPose | SpeciesBody, species: CompiledSpecies): void {
    const {eye} = species.art, length = fish.bodyLength;
    const radius = Math.max(eye.minimum, length * eye.radius);
    this.color.copy(species.eye); this.tint(this.color, fish.depth * 0.6);
    sampleSwimSpine(pose, eye.t, this.sample);
    const {x, y, forwardX, forwardY} = this.sample;
    this.lineColor.copy(WHITE); this.tint(this.lineColor, fish.depth);
    for (let side = -1; side <= 1; side += 2) {
      const cx = x - forwardY * eye.across * length * side, cy = y + forwardX * eye.across * length * side;
      for (let i = 0; i < eye.sides; i++) {
        const a = i / eye.sides * Math.PI * 2, b = (i + 1) / eye.sides * Math.PI * 2;
        this.point(this.shapeBatch, fish, cx, cy, this.color, false);
        this.point(this.shapeBatch, fish, cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, this.color, false);
        this.point(this.shapeBatch, fish, cx + Math.cos(b) * radius, cy + Math.sin(b) * radius, this.color, false);
      }
      if (eye.glint) {
        const gx = cx + this.sunX * radius * 0.34, gy = cy + this.sunY * radius * 0.34;
        this.point(this.shapeBatch, fish, gx - 0.42, gy + 0.3, this.lineColor, false);
        this.point(this.shapeBatch, fish, gx + 0.42, gy + 0.3, this.lineColor, false);
        this.point(this.shapeBatch, fish, gx, gy - 0.5, this.lineColor, false);
      }
    }
  }

  private drawMouth(fish: SpeciesBody, color: THREE.Color, gulp: number): void {
    const x = this.stationX[0], y = this.stationY[0], fx = this.stationFX[0], fy = this.stationFY[0];
    const mouth = gulp * fish.bodyLength * 0.04;
    this.point(this.shapeBatch, fish, x + fx * mouth, y + fy * mouth, color, false);
    this.point(this.shapeBatch, fish, x - fx * mouth * 0.6 - fy * mouth, y - fy * mouth * 0.6 + fx * mouth, color, false);
    this.point(this.shapeBatch, fish, x - fx * mouth * 0.6 + fy * mouth, y - fy * mouth * 0.6 - fx * mouth, color, false);
  }

  private bodyPoint(batch: SurfaceGeometryBatch, fish: SpeciesBody, station: number, across: number, color: THREE.Color, shadow: boolean): void {
    this.point(batch, fish, this.stationX[station] - this.stationFY[station] * across, this.stationY[station] + this.stationFX[station] * across, color, shadow);
  }

  private tint(color: THREE.Color, depth: number): void {
    color.lerp(WATER_TINT, depth * 0.38).multiplyScalar(1 - depth * 0.3);
  }

  private point(batch: SurfaceGeometryBatch, fish: SpeciesBody, x: number, y: number, color: THREE.Color, shadow: boolean): void {
    const scale = shadow ? this.shadowScale : 1;
    batch.pointXY(fish.position.x + (x - fish.position.x) * scale + (shadow ? this.shadowX : 0),
      fish.position.y + (y - fish.position.y) * scale + (shadow ? this.shadowY : 0), color);
  }
}
