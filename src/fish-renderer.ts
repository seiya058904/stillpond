import * as THREE from "three";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  FISH,
  KOI_PALETTES,
  SPINE_NODES,
} from "./config";
import { ButterflyPass } from "./butterflies";
import { DuckweedPass } from "./duckweed";
import {
  createFishAppearance,
  patchesFor,
  type FishAppearance,
} from "./fish-appearance";
import { Koi, SwimState } from "./koi";
import { LotusLeavesPass } from "./lotus-leaves";
import {
  add,
  fromAngle,
  lerp,
  mul,
  normalize,
  perpendicular,
  sub,
  type Vec2,
} from "./math";
import { PondBedPass } from "./pond-bed";
import { School } from "./school";
import { SurfaceDisturbancePass } from "./surface-disturbance";
import { TinyFishRenderer } from "./tiny-fish-renderer";
import { GoldfishRenderer } from "./goldfish-renderer";
import { ButterflyKoiRenderer } from "./butterfly-koi-renderer";
import { ShubunkinRenderer } from "./shubunkin-renderer";
import { SpeciesRenderer } from "./species-renderer";
import { buildRenderSpine } from "./fish-spine";
import { WaterSurfacePass } from "./water-surface";
import { WeatherPass } from "./weather-pass";
import type { WeatherPresetId } from "./weather";

const TRIANGLE_FLOAT_CAPACITY = 72_000;
const LINE_FLOAT_CAPACITY = 18_000;
const DEFAULT_COLOR = new THREE.Color(0xffffff);
// Stations along the caudal fin, in units of body width. The upper and lower
// lobes share the root and separate at a notch, so the tail can bend as a ribbon.
const KOI_TAIL_REACH = [0, 0.46, 0.92, 1.38] as const;
const KOI_TAIL_SPREAD = [0.1, 0.34, 0.54, 0.62] as const;
const KOI_TAIL_NOTCH = [0, 0.04, 0.06, 0.28] as const;

const shadowVertexShader = /* glsl */ `
  varying float vStrength;
  void main() {
    vStrength = color.r;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const shadowFragmentShader = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vStrength;
  void main() {
    gl_FragColor = vec4(uColor, uOpacity * vStrength);
  }
`;

function shadowMaterial(opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(FISH.shadow.color) },
      uOpacity: { value: opacity },
    },
    vertexShader: shadowVertexShader,
    fragmentShader: shadowFragmentShader,
    vertexColors: true,
    transparent: true,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}

class GeometryBatch {
  private readonly values: Float32Array;
  private readonly attribute: THREE.BufferAttribute;
  private readonly colorValues?: Float32Array;
  private readonly colorAttribute?: THREE.BufferAttribute;
  private cursor = 0;
  private previewOrigin: Vec2 | null = null;
  private previewScale = 1;

  public constructor(
    private readonly geometry: THREE.BufferGeometry,
    capacity: number,
    includeColors = false,
  ) {
    this.values = new Float32Array(capacity);
    this.attribute = new THREE.BufferAttribute(this.values, 3);
    this.attribute.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute("position", this.attribute);
    this.geometry.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(CANVAS_WIDTH * 0.5, CANVAS_HEIGHT * 0.5, 0),
      Math.hypot(CANVAS_WIDTH, CANVAS_HEIGHT),
    );
    if (includeColors) {
      this.colorValues = new Float32Array(capacity);
      this.colorAttribute = new THREE.BufferAttribute(this.colorValues, 3);
      this.colorAttribute.setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute("color", this.colorAttribute);
    }
  }

  public reset(): void {
    this.cursor = 0;
  }

  public setPreviewTransform(origin: Vec2 | null, scale = 1): void {
    this.previewOrigin = origin;
    this.previewScale = scale;
  }

  public point(point: Vec2, color: THREE.Color = DEFAULT_COLOR): void {
    if (this.cursor + 3 > this.values.length) return;
    this.values[this.cursor] = this.previewOrigin
      ? CANVAS_WIDTH * 0.5 + (point.x - this.previewOrigin.x) * this.previewScale
      : point.x;
    this.values[this.cursor + 1] = this.previewOrigin
      ? CANVAS_HEIGHT * 0.5 + (point.y - this.previewOrigin.y) * this.previewScale
      : point.y;
    this.values[this.cursor + 2] = 0;
    if (this.colorValues) {
      this.colorValues[this.cursor] = color.r;
      this.colorValues[this.cursor + 1] = color.g;
      this.colorValues[this.cursor + 2] = color.b;
    }
    this.cursor += 3;
  }

  public triangle(a: Vec2, b: Vec2, c: Vec2, color: THREE.Color = DEFAULT_COLOR): void {
    this.point(a, color);
    this.point(b, color);
    this.point(c, color);
  }

  public line(a: Vec2, b: Vec2, color: THREE.Color = DEFAULT_COLOR): void {
    this.point(a, color);
    this.point(b, color);
  }

  public circle(
    center: Vec2,
    radius: number,
    color: THREE.Color = DEFAULT_COLOR,
    segments = 12,
  ): void {
    for (let index = 0; index < segments; index += 1) {
      const angleA = (index / segments) * Math.PI * 2;
      const angleB = ((index + 1) / segments) * Math.PI * 2;
      this.triangle(
        center,
        add(center, mul(fromAngle(angleA), radius)),
        add(center, mul(fromAngle(angleB), radius)),
        color,
      );
    }
  }

  public ellipse(
    center: Vec2,
    forward: Vec2,
    normal: Vec2,
    forwardRadius: number,
    sideRadius: number,
    color: THREE.Color,
    phase: number,
    segments = 10,
  ): void {
    const pointAt = (angle: number): Vec2 => {
      const wobble =
        1 +
        Math.sin(angle * 3 + phase) * 0.08 +
        Math.cos(angle * 2 - phase * 0.7) * 0.045;
      return add(
        add(center, mul(forward, Math.cos(angle) * forwardRadius * wobble)),
        mul(normal, Math.sin(angle) * sideRadius * wobble),
      );
    };

    for (let index = 0; index < segments; index += 1) {
      const angleA = (index / segments) * Math.PI * 2;
      const angleB = ((index + 1) / segments) * Math.PI * 2;
      this.triangle(center, pointAt(angleA), pointAt(angleB), color);
    }
  }

  public commit(): void {
    this.geometry.setDrawRange(0, this.cursor / 3);
    this.attribute.clearUpdateRanges();
    this.attribute.addUpdateRange(0, this.cursor);
    this.attribute.needsUpdate = true;
    if (this.colorAttribute) {
      this.colorAttribute.clearUpdateRanges();
      this.colorAttribute.addUpdateRange(0, this.cursor);
      this.colorAttribute.needsUpdate = true;
    }
  }
}

export class FishRenderer {
  public readonly canvas: HTMLCanvasElement;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly bedScene = new THREE.Scene();
  private readonly shadowScene = new THREE.Scene();
  private readonly fishShadowScene = new THREE.Scene();
  private readonly fishScene = new THREE.Scene();
  private readonly surfaceScene = new THREE.Scene();
  private readonly surfaceShadowScene = new THREE.Scene();
  private readonly surfaceObjectScene = new THREE.Scene();
  private readonly weatherScene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(
    0,
    CANVAS_WIDTH,
    0,
    CANVAS_HEIGHT,
    -10,
    10,
  );
  private readonly surfaceCamera = new THREE.Camera();
  private readonly underwaterTarget: THREE.WebGLRenderTarget;
  private readonly compositeTarget: THREE.WebGLRenderTarget;
  private readonly pondBed: PondBedPass;
  private readonly surfaceDisturbance = new SurfaceDisturbancePass();
  private readonly waterSurface: WaterSurfacePass;
  private readonly weather: WeatherPass;
  private readonly tinyFishRenderer = new TinyFishRenderer();
  private readonly goldfishRenderer = new GoldfishRenderer();
  private readonly butterflyKoiRenderer = new ButterflyKoiRenderer();
  private readonly shubunkinRenderer = new ShubunkinRenderer();
  // Beneath the koi, over the other medium fish: one batch and three draw calls for all of them.
  private readonly speciesRenderer = new SpeciesRenderer(-0.5, -0.4, "large and medium species");
  private readonly duckweed = new DuckweedPass();
  private readonly lotusLeaves = new LotusLeavesPass();
  private readonly butterflies = new ButterflyPass();
  private readonly fishShadowMaterial = shadowMaterial(1);
  private readonly shadowTriangles: GeometryBatch;
  private readonly outerTriangles: GeometryBatch;
  private readonly bodyTriangles: GeometryBatch;
  private readonly outlineLines: GeometryBatch;
  private readonly appearances = Array.from(
    { length: KOI_PALETTES.length },
    (_, index) => createFishAppearance(index),
  );
  private readonly depthAppearances = Array.from(
    { length: KOI_PALETTES.length },
    (_, index) => createFishAppearance(index),
  );
  private readonly shadowStrengthColor = new THREE.Color();
  private readonly glintColor = new THREE.Color();
  private readonly targetFishShadowColor = new THREE.Color(FISH.shadow.color);
  private previousAppearanceTime = -1;
  private currentVisualDepth = 0;
  private previewFamilyIndex: number | null = null;

  public constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(Math.round(CANVAS_WIDTH), Math.round(CANVAS_HEIGHT), false);
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.underwaterTarget = new THREE.WebGLRenderTarget(Math.round(CANVAS_WIDTH), Math.round(CANVAS_HEIGHT), {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
    this.underwaterTarget.texture.generateMipmaps = false;

    this.compositeTarget = new THREE.WebGLRenderTarget(Math.round(CANVAS_WIDTH), Math.round(CANVAS_HEIGHT), {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
    this.compositeTarget.texture.generateMipmaps = false;

    this.pondBed = new PondBedPass();
    this.waterSurface = new WaterSurfacePass(
      this.underwaterTarget.texture,
      this.surfaceDisturbance.texture,
    );
    this.weather = new WeatherPass(this.compositeTarget.texture);
    this.bedScene.add(this.pondBed.mesh);
    this.shadowScene.add(
      this.lotusLeaves.shadowGroup,
      this.tinyFishRenderer.shadowGroup,
      this.goldfishRenderer.shadowGroup,
      this.butterflyKoiRenderer.shadowGroup,
      this.shubunkinRenderer.shadowGroup,
      this.speciesRenderer.shadowGroup,
    );
    this.fishScene.add(this.tinyFishRenderer.group);
    this.fishScene.add(this.goldfishRenderer.group);
    this.fishScene.add(this.butterflyKoiRenderer.group);
    this.fishScene.add(this.shubunkinRenderer.group);
    this.fishScene.add(this.speciesRenderer.group);
    this.surfaceScene.add(this.waterSurface.mesh);
    this.surfaceShadowScene.add(
      this.duckweed.shadowGroup,
      this.butterflies.shadowGroup,
    );
    this.surfaceObjectScene.add(
      this.duckweed.group,
      this.lotusLeaves.group,
      this.butterflies.group,
    );
    this.weatherScene.add(this.weather.mesh);

    const shadowGeometry = new THREE.BufferGeometry();
    const whiteGeometry = new THREE.BufferGeometry();
    const blackGeometry = new THREE.BufferGeometry();
    const lineGeometry = new THREE.BufferGeometry();
    shadowGeometry.name = "fish shadows";
    whiteGeometry.name = "fish silhouettes";
    blackGeometry.name = "fish markings";
    lineGeometry.name = "fish debug lines";
    this.shadowTriangles = new GeometryBatch(
      shadowGeometry,
      TRIANGLE_FLOAT_CAPACITY,
      true,
    );
    this.outerTriangles = new GeometryBatch(whiteGeometry, TRIANGLE_FLOAT_CAPACITY, true);
    this.bodyTriangles = new GeometryBatch(blackGeometry, TRIANGLE_FLOAT_CAPACITY, true);
    this.outlineLines = new GeometryBatch(lineGeometry, LINE_FLOAT_CAPACITY, true);

    const outerMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const bodyMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const lineMaterial = new THREE.LineBasicMaterial({
      vertexColors: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    const shadowMesh = new THREE.Mesh(shadowGeometry, this.fishShadowMaterial);
    const outerMesh = new THREE.Mesh(whiteGeometry, outerMaterial);
    const bodyMesh = new THREE.Mesh(blackGeometry, bodyMaterial);
    const lines = new THREE.LineSegments(lineGeometry, lineMaterial);
    shadowMesh.frustumCulled = false;
    outerMesh.frustumCulled = false;
    bodyMesh.frustumCulled = false;
    lines.frustumCulled = false;
    outerMesh.renderOrder = 1;
    bodyMesh.renderOrder = 2;
    lines.renderOrder = 3;
    this.fishShadowScene.add(shadowMesh);
    this.fishScene.add(outerMesh, bodyMesh, lines);
  }

  public refreshSection(sectionId: string): void {
    switch (sectionId) {
      case "koi":
        this.targetFishShadowColor.setHex(FISH.shadow.color);
        // Eye color and the shared koi palette are baked into appearances.
        this.refreshFishAppearances();
        break;
      case "koi-palettes":
      case "koi-patterns":
        this.refreshFishAppearances();
        break;
      case "tiny-fish":
        this.tinyFishRenderer.refreshConfig();
        break;
      case "pond-bed":
        this.pondBed.refreshConfig();
        break;
      case "water":
        this.waterSurface.refreshConfig();
        break;
      case "lotus":
        this.lotusLeaves.refreshConfig();
        break;
      case "duckweed":
      case "duckweed-patches":
        this.duckweed.refreshConfig();
        break;
      case "butterflies":
        this.butterflies.refreshConfig(true);
        break;
      case "butterfly-spawns":
        this.butterflies.refreshConfig();
        break;
      default:
        break;
    }
  }

  private refreshFishAppearances(): void {
    for (let index = 0; index < this.appearances.length; index += 1) {
      this.appearances[index] = createFishAppearance(index);
      this.depthAppearances[index] = createFishAppearance(index);
    }
  }

  public resize(width: number, height: number, oldWidth: number, oldHeight: number): void {
    this.renderer.setSize(Math.round(width), Math.round(height), false);
    this.underwaterTarget.setSize(Math.round(width), Math.round(height));
    this.compositeTarget.setSize(Math.round(width), Math.round(height));
    this.camera.right = width;
    this.camera.bottom = height;
    this.camera.updateProjectionMatrix();
    this.pondBed.resize(width, height);
    this.surfaceDisturbance.resize(width, height);
    this.waterSurface.resize(width, height);
    this.butterflies.resize(width / oldWidth, height / oldHeight);
  }

  public dispose(): void {
    // Dispose shared geometry/materials once, including plants and the bed.
    // renderer.dispose() alone releases caches, not these GPU allocations.
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    for (const scene of [this.bedScene, this.shadowScene, this.fishShadowScene, this.fishScene,
      this.surfaceScene, this.surfaceShadowScene, this.surfaceObjectScene, this.weatherScene]) {
      scene.traverse(object => {
        const drawable = object as THREE.Mesh;
        if (drawable.geometry) geometries.add(drawable.geometry);
        if (drawable.material) for (const material of Array.isArray(drawable.material) ? drawable.material : [drawable.material]) materials.add(material);
      });
    }
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    this.underwaterTarget.dispose();
    this.compositeTarget.dispose();
    this.surfaceDisturbance.dispose();
    this.renderer.dispose();
  }

  public setWeatherPreset(id: WeatherPresetId, immediate = false): void {
    this.weather.setPreset(id, immediate);
  }

  public setPreviewFamily(index: number | null): void {
    this.previewFamilyIndex = index;
  }

  public draw(school: School, time: number, showDebug: boolean): void {
    this.weather.update(time);
    if (this.previousAppearanceTime >= 0) {
      const deltaTime = Math.min(
        0.1,
        Math.max(0, time - this.previousAppearanceTime),
      );
      const blend = 1 - Math.exp(-deltaTime * 2.25);
      this.fishShadowMaterial.uniforms.uColor.value.lerp(
        this.targetFishShadowColor,
        blend,
      );
    }
    this.previousAppearanceTime = time;
    this.shadowTriangles.reset();
    this.outerTriangles.reset();
    this.bodyTriangles.reset();
    this.outlineLines.reset();

    const previewIndex = this.previewFamilyIndex;
    let selectedFishIndex = 0;
    if (previewIndex !== null) {
      for (let index = 0; index < school.count; index += 1) {
        if (
          FISH.families[index] === previewIndex &&
          (index + 1) % FISH.tinyEvery !== 0
        ) {
          selectedFishIndex = index;
          break;
        }
      }
    }
    const transformOrigin = previewIndex === null
      ? null
      : school.fish[selectedFishIndex].position;
    for (const batch of [this.shadowTriangles, this.outerTriangles, this.bodyTriangles, this.outlineLines]) {
      batch.setPreviewTransform(transformOrigin, previewIndex === null ? 1 : 1.6);
    }

    for (let index = 0; index < (previewIndex === null ? school.count : Math.max(1, school.count)); index += 1) {
      if (previewIndex !== null && index !== selectedFishIndex) continue;
      const fish = school.fish[index];
      buildRenderSpine(fish);
      const appearanceIndex = previewIndex ?? FISH.families[index];
      const appearance = this.depthAppearances[appearanceIndex];
      this.updateDepthAppearance(fish, this.appearances[appearanceIndex], appearance);
      this.drawKoi(fish, appearance);
      if (showDebug) this.drawDebug(fish, appearance);
    }

    this.shadowTriangles.commit();
    this.outerTriangles.commit();
    this.bodyTriangles.commit();
    this.outlineLines.commit();
    this.tinyFishRenderer.group.visible = previewIndex === null;
    this.tinyFishRenderer.shadowGroup.visible = previewIndex === null;
    if (previewIndex === null) this.tinyFishRenderer.update(school.tinyFish, school.smallSpecies);
    this.goldfishRenderer.group.visible = previewIndex === null;
    this.goldfishRenderer.shadowGroup.visible = previewIndex === null;
    if (previewIndex === null) this.goldfishRenderer.update(school.goldfish, this.weather.surface);
    this.butterflyKoiRenderer.group.visible = previewIndex === null;
    this.butterflyKoiRenderer.shadowGroup.visible = previewIndex === null;
    if (previewIndex === null) this.butterflyKoiRenderer.update(school.butterflyKoi, this.weather.surface);
    this.shubunkinRenderer.group.visible = previewIndex === null;
    this.shubunkinRenderer.shadowGroup.visible = previewIndex === null;
    if (previewIndex === null) this.shubunkinRenderer.update(school.shubunkin, this.weather.surface, time);
    if (previewIndex === null) {
      this.speciesRenderer.update(school.species.populations, this.weather.surface, time);
    } else {
      this.speciesRenderer.setVisible(false);
    }
    this.pondBed.update(time);
    this.surfaceDisturbance.render(
      this.renderer,
      school,
      time,
      previewIndex === null ? null : selectedFishIndex,
    );
    this.waterSurface.update(school, time, this.weather.surface);
    this.duckweed.update(time, school.ripples, this.weather.surface);
    this.lotusLeaves.update(time, school.ripples, this.weather.surface);
    this.butterflies.update(time, this.weather.surface, school.ripples);

    this.renderer.setRenderTarget(this.underwaterTarget);
    this.renderer.clear();
    this.renderer.autoClear = false;
    this.renderer.render(this.bedScene, this.camera);
    this.renderer.render(this.shadowScene, this.camera);
    this.renderer.render(this.fishShadowScene, this.camera);
    this.renderer.render(this.fishScene, this.camera);
    this.renderer.autoClear = true;
    this.renderer.setRenderTarget(this.compositeTarget);
    this.renderer.clear();
    this.renderer.render(this.surfaceScene, this.surfaceCamera);
    this.renderer.autoClear = false;
    this.renderer.render(this.surfaceShadowScene, this.camera);
    this.renderer.render(this.surfaceObjectScene, this.camera);
    this.renderer.autoClear = true;
    this.renderer.setRenderTarget(null);
    this.renderer.clear();
    this.renderer.render(this.weatherScene, this.surfaceCamera);
  }

  private widthAt(fish: Koi, node: number): number {
    const t = node / (SPINE_NODES - 1);
    const profile =
      t < 0.18
        ? 0.73 + (t / 0.18) * 0.27
        : Math.pow(Math.max(0, 1 - (t - 0.18) / 0.82), 0.72);
    return Math.max(0.7, fish.bodyWidth * profile);
  }

  private visualDepth(depth: number): number {
    const range = Math.max(FISH.depth.visualEnd - FISH.depth.visualStart, 0.001);
    const linear = Math.max(
      0,
      Math.min(1, (depth - FISH.depth.visualStart) / range),
    );
    return linear * linear * (3 - 2 * linear);
  }

  private updateDepthAppearance(
    fish: Koi,
    source: FishAppearance,
    target: FishAppearance,
  ): void {
    const visualDepth = this.visualDepth(fish.depth);
    this.applyDepthColor(source.base, target.base, visualDepth);
    this.applyDepthColor(source.accent, target.accent, visualDepth);
    this.applyDepthColor(source.marking, target.marking, visualDepth);
    this.applyDepthColor(source.fin, target.fin, visualDepth);
    this.applyDepthColor(source.eye, target.eye, visualDepth);
  }

  private applyDepthColor(
    source: THREE.Color,
    target: THREE.Color,
    visualDepth: number,
  ): void {
    const brightness = 1 + (FISH.depth.deepBrightness - 1) * visualDepth;
    const saturation = 1 + (FISH.depth.deepSaturation - 1) * visualDepth;
    const luminance = source.r * 0.2126 + source.g * 0.7152 + source.b * 0.0722;
    const [tintR, tintG, tintB] = FISH.depth.deepWaterTint;
    target.setRGB(
      (luminance + (source.r - luminance) * saturation) *
        brightness *
        (1 + (tintR - 1) * visualDepth),
      (luminance + (source.g - luminance) * saturation) *
        brightness *
        (1 + (tintG - 1) * visualDepth),
      (luminance + (source.b - luminance) * saturation) *
        brightness *
        (1 + (tintB - 1) * visualDepth),
    );
  }

  private addShadowTriangle(a: Vec2, b: Vec2, c: Vec2): void {
    const shadowOffset = {
      x:
        FISH.shadow.offset.x * this.weather.surface.shadowScale * -this.weather.surface.lightDirection.x / 0.58 +
        FISH.shadow.depthOffset.x * this.currentVisualDepth,
      y:
        FISH.shadow.offset.y * this.weather.surface.shadowScale * this.weather.surface.lightDirection.y / 0.82 +
        FISH.shadow.depthOffset.y * this.currentVisualDepth,
    };
    const opacity =
      FISH.shadow.surfaceOpacity +
      (FISH.shadow.deepOpacity - FISH.shadow.surfaceOpacity) *
        this.currentVisualDepth;
    this.shadowStrengthColor.setRGB(
      opacity,
      opacity,
      opacity,
    );
    this.shadowTriangles.triangle(
      add(a, shadowOffset),
      add(b, shadowOffset),
      add(c, shadowOffset),
      this.shadowStrengthColor,
    );
  }

  private addShadowCircle(center: Vec2, radius: number): void {
    const shadowOffset = {
      x:
        FISH.shadow.offset.x * this.weather.surface.shadowScale * -this.weather.surface.lightDirection.x / 0.58 +
        FISH.shadow.depthOffset.x * this.currentVisualDepth,
      y:
        FISH.shadow.offset.y * this.weather.surface.shadowScale * this.weather.surface.lightDirection.y / 0.82 +
        FISH.shadow.depthOffset.y * this.currentVisualDepth,
    };
    const opacity =
      FISH.shadow.surfaceOpacity +
      (FISH.shadow.deepOpacity - FISH.shadow.surfaceOpacity) *
        this.currentVisualDepth;
    this.shadowStrengthColor.setRGB(
      opacity,
      opacity,
      opacity,
    );
    this.shadowTriangles.circle(
      add(center, shadowOffset),
      radius,
      this.shadowStrengthColor,
    );
  }

  private silhouetteTriangle(
    a: Vec2,
    b: Vec2,
    c: Vec2,
    color: THREE.Color,
  ): void {
    this.addShadowTriangle(a, b, c);
    this.outerTriangles.triangle(a, b, c, color);
  }

  private silhouetteCircle(center: Vec2, radius: number, color: THREE.Color): void {
    this.addShadowCircle(center, radius);
    this.outerTriangles.circle(center, radius, color);
  }

  private drawKoi(fish: Koi, appearance: FishAppearance): void {
    this.currentVisualDepth = this.visualDepth(fish.depth);
    const left: Vec2[] = [];
    const right: Vec2[] = [];

    for (let node = 0; node < SPINE_NODES; node += 1) {
      const previous = Math.max(0, node - 1);
      const next = Math.min(SPINE_NODES - 1, node + 1);
      const tangent = normalize(
        sub(fish.renderSpine[previous], fish.renderSpine[next]),
        fromAngle(fish.heading),
      );
      const normal = perpendicular(tangent);
      const halfWidth = this.widthAt(fish, node);
      left[node] = add(fish.renderSpine[node], mul(normal, halfWidth));
      right[node] = add(fish.renderSpine[node], mul(normal, -halfWidth));
    }

    const pectoralFront = 3;
    const pectoralCenter = 4;
    const pectoralBack = 6;
    const pectoralTangent = normalize(
      sub(fish.renderSpine[pectoralCenter - 1], fish.renderSpine[pectoralCenter + 1]),
      fromAngle(fish.heading),
    );
    const pectoralNormal = perpendicular(pectoralTangent);
    const gulpProgress =
      fish.gulpAnimation / Math.max(FISH.feeding.animationDurationSeconds, 0.001);
    const gulpPaddle = Math.sin(Math.PI * gulpProgress) * 0.85;
    const paddleActivity =
      (fish.state === SwimState.Hover ? 1 : fish.state === SwimState.Pivot ? 0.85 : 0.45)
      + gulpPaddle;
    const finPulse =
      0.82 +
        paddleActivity * 0.25 * Math.sin(fish.finPhase);
    // The two pectorals row alternately; a turn opens the inside fin as a brake.
    const leftPulse = 0.82 + paddleActivity * 0.25 * Math.sin(fish.finPhase);
    const rightPulse = 0.82 + paddleActivity * 0.25 * Math.sin(fish.finPhase + Math.PI);
    const leftReach = fish.bodyWidth * (0.55 + paddleActivity * 0.25 + Math.max(0, -fish.angularVelocity) * 0.16) * leftPulse;
    const rightReach = fish.bodyWidth * (0.55 + paddleActivity * 0.25 + Math.max(0, fish.angularVelocity) * 0.16) * rightPulse;
    const leftPectoral = add(
      add(left[pectoralCenter], mul(pectoralNormal, leftReach)),
      mul(pectoralTangent, -fish.bodyWidth * 0.22),
    );
    const rightPectoral = add(
      add(right[pectoralCenter], mul(pectoralNormal, -rightReach)),
      mul(pectoralTangent, -fish.bodyWidth * 0.22),
    );
    this.silhouetteTriangle(
      left[pectoralFront],
      leftPectoral,
      left[pectoralBack],
      appearance.fin,
    );
    this.silhouetteTriangle(
      right[pectoralFront],
      right[pectoralBack],
      rightPectoral,
      appearance.fin,
    );

    const pelvicFront = 7;
    const pelvicCenter = 8;
    const pelvicBack = 9;
    const pelvicTangent = normalize(
      sub(fish.renderSpine[pelvicCenter - 1], fish.renderSpine[pelvicCenter + 1]),
      fromAngle(fish.heading),
    );
    const pelvicNormal = perpendicular(pelvicTangent);
    const pelvicReach = fish.bodyWidth * (0.28 + 0.05 * finPulse);
    const leftPelvic = add(left[pelvicCenter], mul(pelvicNormal, pelvicReach));
    const rightPelvic = add(right[pelvicCenter], mul(pelvicNormal, -pelvicReach));
    this.silhouetteTriangle(
      left[pelvicFront],
      leftPelvic,
      left[pelvicBack],
      appearance.fin,
    );
    this.silhouetteTriangle(
      right[pelvicFront],
      right[pelvicBack],
      rightPelvic,
      appearance.fin,
    );

    for (let node = SPINE_NODES - 2; node >= 0; node -= 1) {
      this.silhouetteTriangle(
        left[node],
        right[node],
        right[node + 1],
        appearance.base,
      );
      this.silhouetteTriangle(
        left[node],
        right[node + 1],
        left[node + 1],
        appearance.base,
      );
    }

    const headForward = normalize(
      sub(fish.renderSpine[0], fish.renderSpine[1]),
      fromAngle(fish.heading),
    );
    const headNormal = perpendicular(headForward);
    const noseCenter = add(fish.renderSpine[0], mul(headForward, fish.bodyWidth * 0.43));
    const noseHalfWidth = this.widthAt(fish, 0) * 0.72;
    const noseLeft = add(noseCenter, mul(headNormal, noseHalfWidth));
    const noseRight = add(noseCenter, mul(headNormal, -noseHalfWidth));
    this.silhouetteTriangle(left[0], noseLeft, noseRight, appearance.base);
    this.silhouetteTriangle(left[0], noseRight, right[0], appearance.base);
    this.silhouetteCircle(
      noseCenter,
      Math.max(1, noseHalfWidth * 0.72),
      appearance.base,
    );

    const tailNode = SPINE_NODES - 1;
    const tailForward = normalize(
      sub(fish.renderSpine[tailNode - 1], fish.renderSpine[tailNode]),
      fromAngle(fish.heading),
    );
    const tailNormal = perpendicular(tailForward);
    const tailBackward = mul(tailForward, -1);
    const tailOpen = 1 + 0.14 * Math.sin(fish.swimPhase - 0.8);
    const tailEdge = (station: number, across: number): Vec2 => {
      // A wave travels off the fin: each station trails the last by a little more.
      const s = station / (KOI_TAIL_REACH.length - 1);
      const sway = fish.bodyWidth * (
        Math.sin(fish.swimPhase - 1.3 - s * 2.4) * 0.3 * s * (0.2 + fish.tailEffort)
        + fish.turnBend * 0.28 * s * s
      );
      return add(
        add(fish.renderSpine[tailNode], mul(tailBackward, fish.bodyWidth * KOI_TAIL_REACH[station])),
        mul(tailNormal, sway + across * fish.bodyWidth * tailOpen),
      );
    };
    for (let station = 0; station < KOI_TAIL_REACH.length - 1; station += 1) {
      for (let side = -1; side <= 1; side += 2) {
        const innerA = tailEdge(station, side * KOI_TAIL_NOTCH[station]);
        const outerA = tailEdge(station, side * KOI_TAIL_SPREAD[station]);
        const innerB = tailEdge(station + 1, side * KOI_TAIL_NOTCH[station + 1]);
        const outerB = tailEdge(station + 1, side * KOI_TAIL_SPREAD[station + 1]);
        this.silhouetteTriangle(innerA, outerA, outerB, appearance.fin);
        this.silhouetteTriangle(innerA, outerB, innerB, appearance.fin);
      }
    }

    // Pattern positions are authored in normalized body space. The shapes sample
    // the live spine, so they stay attached when the fish bends and turns.
    for (const [patchIndex, patch] of patchesFor(appearance).entries()) {
      const spinePosition = patch.position * (SPINE_NODES - 1);
      const node = Math.min(SPINE_NODES - 2, Math.floor(spinePosition));
      const amount = spinePosition - node;
      const center = lerp(fish.renderSpine[node], fish.renderSpine[node + 1], amount);
      const previous = Math.max(0, node - 1);
      const next = Math.min(SPINE_NODES - 1, node + 2);
      const forward = normalize(
        sub(fish.renderSpine[previous], fish.renderSpine[next]),
        fromAngle(fish.heading),
      );
      const normal = perpendicular(forward);
      const localWidth =
        this.widthAt(fish, node) * (1 - amount) +
        this.widthAt(fish, node + 1) * amount;
      const patchCenter = add(center, mul(normal, localWidth * patch.offset));
      const patchColor =
        patch.color === "accent" ? appearance.accent : appearance.marking;

      this.bodyTriangles.ellipse(
        patchCenter,
        forward,
        normal,
        fish.bodyLength * patch.length,
        localWidth * patch.width,
        patchColor,
        patchIndex * 1.73 + patch.position * 5.1,
      );
    }

    const eyeAnchor = add(
      fish.renderSpine[0],
      mul(headForward, fish.bodyWidth * 0.08),
    );
    const eyeOffset = this.widthAt(fish, 0) * 0.58;
    const eyeRadius = Math.max(0.58, fish.bodyWidth * 0.11);
    this.bodyTriangles.circle(
      add(eyeAnchor, mul(headNormal, eyeOffset)),
      eyeRadius,
      appearance.eye,
      6,
    );
    this.bodyTriangles.circle(
      add(eyeAnchor, mul(headNormal, -eyeOffset)),
      eyeRadius,
      appearance.eye,
      6,
    );
    // A speck of reflected sky, only where an eye is large enough to carry it.
    if (eyeRadius >= 0.8) {
      this.glintColor.copy(appearance.base).lerp(DEFAULT_COLOR, 0.72);
      const glintOffset = { x: this.weather.surface.lightDirection.x * eyeRadius * 0.35, y: -this.weather.surface.lightDirection.y * eyeRadius * 0.35 };
      for (const side of [1, -1]) {
        this.bodyTriangles.circle(
          add(add(eyeAnchor, mul(headNormal, side * eyeOffset)), glintOffset),
          eyeRadius * 0.42,
          this.glintColor,
          4,
        );
      }
    }
  }

  private drawDebug(fish: Koi, appearance: FishAppearance): void {
    for (let node = 0; node < SPINE_NODES - 1; node += 1) {
      this.outlineLines.line(
        fish.renderSpine[node],
        fish.renderSpine[node + 1],
        appearance.eye,
      );
    }
  }
}
