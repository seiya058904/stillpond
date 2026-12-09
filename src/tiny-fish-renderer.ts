import * as THREE from "three";
import { TINY_FISH } from "./config";
import type { SmallSpeciesId } from "./settings/species";
import { SMALL_SPECIES_PALETTES, type SmallSpeciesPalette } from "./species-art";
import { SurfaceGeometryBatch } from "./surface-geometry";
import { TinyFishSchools, type TinyFishAgent } from "./tiny-fish";

interface TinyFishPalette {
  body: THREE.Color;
  light: THREE.Color;
  accent: THREE.Color;
  fin: THREE.Color;
  eye: THREE.Color;
}

const compilePalette = (palette: SmallSpeciesPalette): TinyFishPalette => ({
  body: new THREE.Color(palette.body),
  light: new THREE.Color(palette.light),
  accent: new THREE.Color(palette.accent),
  fin: new THREE.Color(palette.fin),
  eye: new THREE.Color(palette.eye),
});

const PALETTES: readonly TinyFishPalette[] = TINY_FISH.palettes.map(compilePalette);
const SHOAL_PALETTES: Record<SmallSpeciesId, readonly TinyFishPalette[]> = {
  "white-cloud": SMALL_SPECIES_PALETTES["white-cloud"].map(compilePalette),
  "paradise-fish": SMALL_SPECIES_PALETTES["paradise-fish"].map(compilePalette),
};
// Precomputed 5-segment eye unit circle for zero-allocation tiny-fish eyes.
const EYE_COS = Array.from({ length: 6 }, (_, i) => Math.cos((i / 5) * Math.PI * 2));
const EYE_SIN = Array.from({ length: 6 }, (_, i) => Math.sin((i / 5) * Math.PI * 2));

/** Medaka in another color: the same drawing, from the species' own palette. */
export interface TinyFishShoals {
  readonly id: SmallSpeciesId;
  readonly count: number;
  readonly schools: TinyFishSchools;
}

export class TinyFishRenderer {
  public readonly shadowGroup = new THREE.Group();
  public readonly group = new THREE.Group();

  private readonly shadowGeometry = new THREE.BufferGeometry();
  private readonly shapeGeometry = new THREE.BufferGeometry();
  private readonly detailGeometry = new THREE.BufferGeometry();
  private readonly shadowMaterial = new THREE.MeshBasicMaterial({
    color: TINY_FISH.shadow.color,
    opacity: TINY_FISH.shadow.opacity,
    transparent: true,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  private readonly shadowBatch = new SurfaceGeometryBatch(
    this.shadowGeometry,
    16_384,
  );
  private readonly shapeBatch = new SurfaceGeometryBatch(
    this.shapeGeometry,
    32_768,
    true,
  );
  private readonly detailBatch = new SurfaceGeometryBatch(
    this.detailGeometry,
    24_576,
    true,
  );

  public constructor() {
    this.shadowGeometry.name = "tiny fish shadows";
    this.shapeGeometry.name = "tiny fish silhouettes";
    this.detailGeometry.name = "tiny fish markings";

    const colorMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });

    const shadowMesh = new THREE.Mesh(this.shadowGeometry, this.shadowMaterial);
    const shapeMesh = new THREE.Mesh(this.shapeGeometry, colorMaterial);
    const detailMesh = new THREE.Mesh(this.detailGeometry, colorMaterial);
    shadowMesh.frustumCulled = false;
    shapeMesh.frustumCulled = false;
    detailMesh.frustumCulled = false;
    shadowMesh.renderOrder = 1;
    shapeMesh.renderOrder = 4;
    detailMesh.renderOrder = 5;
    this.shadowGroup.add(shadowMesh);
    this.group.add(shapeMesh, detailMesh);
    this.refreshConfig();
  }

  public refreshConfig(): void {
    this.shadowMaterial.color.setHex(TINY_FISH.shadow.color);
    this.shadowMaterial.opacity = TINY_FISH.shadow.opacity;
    for (const [index, palette] of TINY_FISH.palettes.entries()) {
      const target = PALETTES[index];
      if (!target) continue;
      target.body.setHex(palette.body);
      target.light.setHex(palette.light);
      target.accent.setHex(palette.accent);
      target.fin.setHex(palette.fin);
      target.eye.setHex(palette.eye);
    }
  }

  public update(schools: TinyFishSchools, shoals: readonly TinyFishShoals[] = []): void {
    let population = schools.fish.length;
    for (const shoal of shoals) if (shoal.count > 0) population += shoal.schools.fish.length;
    // Each body uses 24 shadow, 30 silhouette and 36 detail vertices. Reserve
    // for the existing population before filling; the default buffers stay small.
    this.shadowBatch.reserve(population * 72);
    this.shapeBatch.reserve(population * 90);
    this.detailBatch.reserve(population * 108);
    this.shadowBatch.reset();
    this.shapeBatch.reset();
    this.detailBatch.reset();

    for (const fish of schools.fish) {
      if (fish.schoolIndex >= TINY_FISH.visibleSchoolCount) continue;
      this.drawFish(fish, PALETTES);
    }
    for (const shoal of shoals) {
      for (const fish of shoal.schools.fish) {
        if (fish.schoolIndex >= shoal.count) continue;
        this.drawFish(fish, SHOAL_PALETTES[shoal.id]);
      }
    }

    this.shadowBatch.commit();
    this.shapeBatch.commit();
    this.detailBatch.commit();
  }

  private drawFish(fish: TinyFishAgent, palettes: readonly TinyFishPalette[]): void {
    const palette = palettes[fish.palette % palettes.length];
    const vm = Math.hypot(fish.velocity.x, fish.velocity.y);
    const fx = vm > 0.0001 ? fish.velocity.x / vm : 1;
    const fy = vm > 0.0001 ? fish.velocity.y / vm : 0;
    const sx = -fy, sy = fx;
    const px = fish.position.x, py = fish.position.y;
    const len = fish.bodyLength, wid = fish.bodyWidth;

    this.drawBody(this.shadowBatch, px + TINY_FISH.shadow.offset.x, py + TINY_FISH.shadow.offset.y, fx, fy, sx, sy, fish);
    this.drawBody(this.shapeBatch, px, py, fx, fy, sx, sy, fish, palette);

    const finRootX = px + fx * len * 0.02, finRootY = py + fy * len * 0.02;
    const finBackX = px - fx * len * 0.18, finBackY = py - fy * len * 0.18;
    const finReach = wid * TINY_FISH.finReachScale;
    const sb = this.shapeBatch;
    for (let dir = -1; dir <= 1; dir += 2) {
      sb.pointXY(finRootX, finRootY, palette.fin);
      sb.pointXY(finRootX + sx * finReach * dir, finRootY + sy * finReach * dir, palette.fin);
      sb.pointXY(finBackX, finBackY, palette.fin);
    }

    const sfX = px + fx * len * 0.08, sfY = py + fy * len * 0.08;
    const sbX = px - fx * len * 0.09, sbY = py - fy * len * 0.09;
    const sw = wid * 0.2;
    const swX = sx * sw, swY = sy * sw;
    const db = this.detailBatch;
    db.pointXY(sfX + swX, sfY + swY, palette.accent);
    db.pointXY(sfX - swX, sfY - swY, palette.accent);
    db.pointXY(sbX - swX, sbY - swY, palette.accent);
    db.pointXY(sfX + swX, sfY + swY, palette.accent);
    db.pointXY(sbX - swX, sbY - swY, palette.accent);
    db.pointXY(sbX + swX, sbY + swY, palette.accent);

    const efX = px + fx * len * 0.31, efY = py + fy * len * 0.31;
    const eyeOff = wid * 0.58, eyeR = TINY_FISH.eyeRadius;
    for (let dir = -1; dir <= 1; dir += 2) {
      const ecx = efX + sx * eyeOff * dir, ecy = efY + sy * eyeOff * dir;
      for (let i = 0; i < 5; i++) {
        db.pointXY(ecx, ecy, palette.eye);
        db.pointXY(ecx + EYE_COS[i] * eyeR, ecy + EYE_SIN[i] * eyeR, palette.eye);
        db.pointXY(ecx + EYE_COS[i + 1] * eyeR, ecy + EYE_SIN[i + 1] * eyeR, palette.eye);
      }
    }
  }

  private drawBody(
    batch: SurfaceGeometryBatch,
    cx: number,
    cy: number,
    fx: number,
    fy: number,
    sx: number,
    sy: number,
    fish: TinyFishAgent,
    palette?: TinyFishPalette,
  ): void {
    const len = fish.bodyLength, wid = fish.bodyWidth;
    const noseX = cx + fx * len * 0.5, noseY = cy + fy * len * 0.5;
    const frontX = cx + fx * len * 0.16, frontY = cy + fy * len * 0.16;
    const flX = frontX + sx * wid, flY = frontY + sy * wid;
    const frX = frontX - sx * wid, frY = frontY - sy * wid;
    const undulation = Math.sin(fish.tailPhase - 0.8) * wid * 0.2;
    const backX = cx - fx * len * 0.34, backY = cy - fy * len * 0.34;
    const blOff = wid * 0.48 + undulation, brOff = -wid * 0.48 + undulation;
    const blX = backX + sx * blOff, blY = backY + sy * blOff;
    const brX = backX + sx * brOff, brY = backY + sy * brOff;
    const trX = cx - fx * len * 0.44 + sx * undulation * 1.5;
    const trY = cy - fy * len * 0.44 + sy * undulation * 1.5;

    const bodyColor = palette?.body;
    const frontColor = palette?.light;
    batch.pointXY(noseX, noseY, frontColor); batch.pointXY(flX, flY, frontColor); batch.pointXY(cx, cy, frontColor);
    batch.pointXY(noseX, noseY, frontColor); batch.pointXY(cx, cy, frontColor); batch.pointXY(frX, frY, frontColor);
    batch.pointXY(flX, flY, bodyColor); batch.pointXY(blX, blY, bodyColor); batch.pointXY(cx, cy, bodyColor);
    batch.pointXY(cx, cy, bodyColor); batch.pointXY(blX, blY, bodyColor); batch.pointXY(brX, brY, bodyColor);
    batch.pointXY(cx, cy, bodyColor); batch.pointXY(brX, brY, bodyColor); batch.pointXY(frX, frY, bodyColor);
    batch.pointXY(blX, blY, bodyColor); batch.pointXY(trX, trY, bodyColor); batch.pointXY(brX, brY, bodyColor);

    const tailLength = len * TINY_FISH.tailLengthScale;
    const tailSwing = Math.sin(fish.tailPhase) * wid * 0.44;
    const tcX = trX - fx * tailLength + sx * tailSwing;
    const tcY = trY - fy * tailLength + sy * tailSwing;
    const tailHalfWidth = wid * TINY_FISH.tailWidthScale;
    const upX = tcX + sx * tailHalfWidth, upY = tcY + sy * tailHalfWidth;
    const loX = tcX - sx * tailHalfWidth, loY = tcY - sy * tailHalfWidth;
    const notchX = trX - fx * tailLength * 0.94 + sx * tailSwing * 0.44;
    const notchY = trY - fy * tailLength * 0.94 + sy * tailSwing * 0.44;
    const tailColor = palette?.fin;
    batch.pointXY(trX, trY, tailColor); batch.pointXY(upX, upY, tailColor); batch.pointXY(notchX, notchY, tailColor);
    batch.pointXY(trX, trY, tailColor); batch.pointXY(notchX, notchY, tailColor); batch.pointXY(loX, loY, tailColor);
  }
}
