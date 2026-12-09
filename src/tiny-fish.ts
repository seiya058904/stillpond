import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  TINY_FISH,
  TINY_FISH_SCHOOLS,
  viewportPoint,
  type TinyFishSchoolSetting,
} from "./config";
import {
  clamp,
  fromAngle,
  length,
  mul,
  sub,
  vec,
  wrapAngle,
  type Vec2,
  XorShift32,
} from "./math";
export interface FishAvoidance { avoidance(x: number, y: number, radius: number): Vec2 }
/** Medaka read the live settings; a small species inherits them and adds its own count and size. */
export type TinyFishConfig = typeof TINY_FISH;

export interface TinyFishAgent {
  position: Vec2;
  velocity: Vec2;
  bodyLength: number;
  bodyWidth: number;
  tailPhase: number;
  phase: number;
  palette: number;
  schoolIndex: number;
  cruiseSpeed: number;
  fleeDelay: number;
  fleeTime: number;
  fleeDuration: number;
  swimState: "accelerate" | "steady" | "decelerate";
}

interface TinySchoolRange {
  start: number;
  count: number;
  phase: number;
  setting: TinyFishSchoolSetting;
  placement: Vec2;
}

export class TinyFishSchools {
  public readonly fish: TinyFishAgent[] = [];

  private readonly ranges: TinySchoolRange[] = [];
  private readonly random: XorShift32;
  private readonly config: TinyFishConfig;
  private readonly schools: readonly TinyFishSchoolSetting[];
  private readonly seed: number;
  private callPoint = vec();

  public constructor(config: TinyFishConfig = TINY_FISH, schools: readonly TinyFishSchoolSetting[] = TINY_FISH_SCHOOLS, seed = 0x51a7f15c) {
    this.config = config;
    this.schools = schools;
    this.seed = seed;
    this.random = new XorShift32(seed);
    this.reset();
  }

  public reset(): void {
    this.fish.length = 0;
    this.ranges.length = 0;
    this.random.state = this.seed;
    const TINY_FISH = this.config;

    for (const [schoolIndex, setting] of this.schools.entries()) {
      const start = this.fish.length;
      const placement = viewportPoint(setting.x, setting.y);
      for (let index = 0; index < setting.count; index += 1) {
        const angle = this.random.range(0, Math.PI * 2);
        const radius = Math.sqrt(this.random.unit());
        const position = vec(
          placement.x + Math.cos(angle) * setting.spreadX * radius,
          placement.y + Math.sin(angle) * setting.spreadY * radius,
        );
        const heading = setting.heading + this.random.range(-0.34, 0.34);
        const bodyLength =
          this.random.range(TINY_FISH.bodyLength[0], TINY_FISH.bodyLength[1]) *
          setting.sizeScale;
        const cruiseSpeed =
          this.random.range(TINY_FISH.cruiseSpeed[0], TINY_FISH.cruiseSpeed[1]) *
          setting.speedScale;
        this.fish.push({
          position,
          velocity: mul(fromAngle(heading), cruiseSpeed),
          bodyLength,
          bodyWidth:
            bodyLength *
            this.random.range(
              TINY_FISH.bodyWidthRatio[0],
              TINY_FISH.bodyWidthRatio[1],
            ),
          tailPhase: this.random.range(0, Math.PI * 2),
          phase: this.random.range(0, Math.PI * 2),
          palette: setting.palette,
          schoolIndex,
          cruiseSpeed,
          fleeDelay: -1,
          fleeTime: 0,
          fleeDuration: TINY_FISH.flee.duration[0],
          swimState: "steady",
        });
      }
      this.ranges.push({
        start,
        count: setting.count,
        phase: this.random.range(0, Math.PI * 2),
        setting,
        placement: { ...placement },
      });
    }
  }

  public refreshConfig(): void {
    // Bulk undo/reset can change placement without a drag notification.
    for (let index = 0; index < this.ranges.length; index++) this.syncSchoolPosition(index);
    const previous = new Map<string, TinyFishAgent>();
    for (const [schoolIndex, range] of this.ranges.entries()) {
      for (let index = 0; index < range.count; index += 1) {
        previous.set(`${schoolIndex}:${index}`, this.fish[range.start + index]);
      }
    }
    this.reset();
    for (const range of this.ranges) {
      for (let index = 0; index < range.count; index += 1) {
        const next = this.fish[range.start + index];
        const old = previous.get(`${next.schoolIndex}:${index}`);
        if (!old) continue;
        next.position = { ...old.position };
        next.velocity = { ...old.velocity };
        next.tailPhase = old.tailPhase;
        next.phase = old.phase;
        next.fleeDelay = old.fleeDelay;
        next.fleeTime = old.fleeTime;
        next.fleeDuration = old.fleeDuration;
      }
    }
  }

  public resize(scaleX: number, scaleY: number): void {
    for (const fish of this.fish) {
      fish.position.x *= scaleX;
      fish.position.y *= scaleY;
    }
    for (const range of this.ranges) {
      range.placement.x *= scaleX;
      range.placement.y *= scaleY;
    }
    this.callPoint.x *= scaleX;
    this.callPoint.y *= scaleY;
  }

  public syncSchoolPosition(schoolIndex: number): void {
    const range = this.ranges[schoolIndex], setting = this.schools[schoolIndex];
    if (!range || !setting) return;
    // Synchronize the authored origin, preserving each fish's natural drift.
    // Repeated or stale light callbacks after a heavy refresh are then no-ops.
    const placement = viewportPoint(setting.x, setting.y);
    const shiftX = placement.x - range.placement.x, shiftY = placement.y - range.placement.y;
    if (shiftX === 0 && shiftY === 0) return;
    for (let index = range.start; index < range.start + range.count; index++) {
      this.fish[index].position.x += shiftX;
      this.fish[index].position.y += shiftY;
    }
    range.placement = placement;
  }

  public fleeFrom(point: Vec2): void {
    const TINY_FISH = this.config;
    this.callPoint = { ...point };
    const visibleSchools = Math.min(
      TINY_FISH.visibleSchoolCount,
      this.ranges.length,
    );
    for (const fish of this.fish) {
      if (fish.schoolIndex >= visibleSchools) continue;
      const distance = length(sub(fish.position, point));
      if (distance > TINY_FISH.flee.reactionRadius) continue;
      fish.fleeDelay =
        distance / TINY_FISH.flee.propagationSpeed +
        this.random.range(0, TINY_FISH.flee.randomDelay);
      fish.fleeTime = 0;
      fish.fleeDuration = this.random.range(
        TINY_FISH.flee.duration[0],
        TINY_FISH.flee.duration[1],
      );
    }
  }

  public update(dt: number, time: number, avoid: readonly FishAvoidance[] = []): void {
    const visibleSchools = Math.min(
      this.config.visibleSchoolCount,
      this.ranges.length,
    );
    for (let schoolIndex = 0; schoolIndex < visibleSchools; schoolIndex += 1) {
      this.updateSchool(this.ranges[schoolIndex], dt, time, avoid);
    }
  }

  private updateSchool(range: TinySchoolRange, dt: number, time: number, avoid: readonly FishAvoidance[]): void {
    const TINY_FISH = this.config;
    const start = range.start, end = start + range.count, invCount = 1 / range.count;
    let centerX = 0, centerY = 0, avgVx = 0, avgVy = 0;
    for (let index = start; index < end; index += 1) {
      const f = this.fish[index];
      centerX += f.position.x; centerY += f.position.y;
      avgVx += f.velocity.x; avgVy += f.velocity.y;
    }
    centerX *= invCount; centerY *= invCount;
    avgVx *= invCount; avgVy *= invCount;
    const avgSpeed = Math.hypot(avgVx, avgVy);
    const schoolForwardX = avgSpeed > 0.0001 ? avgVx / avgSpeed : Math.cos(range.setting.heading);
    const schoolForwardY = avgSpeed > 0.0001 ? avgVy / avgSpeed : Math.sin(range.setting.heading);

    const neighbourRadius = TINY_FISH.neighbourRadius;
    const separationRadius = TINY_FISH.separationRadius;
    const wanderStrength = TINY_FISH.wanderStrength;
    const cohesionStrength = TINY_FISH.cohesionStrength;
    const alignmentStrength = TINY_FISH.alignmentStrength;
    const separationStrength = TINY_FISH.separationStrength;
    const swirlStrength = TINY_FISH.swirlStrength;
    const edgeStrength = TINY_FISH.edgeStrength;
    const margin = TINY_FISH.edgeMargin;
    const edgeScale = margin > 0 ? margin : 1;
    const speedVariation = TINY_FISH.speedVariation;
    const fleeDirStrength = TINY_FISH.flee.directionStrength;
    const fleeSchoolStrength = TINY_FISH.flee.schoolingStrength;
    const fleeSpeed0 = TINY_FISH.flee.speed[0], fleeSpeedSpan = TINY_FISH.flee.speed[1] - fleeSpeed0;
    const fleeImpulse = TINY_FISH.flee.initialImpulse * 0.2;
    const maxTurnStep = TINY_FISH.maximumTurnRate * dt;
    const response = 1 - Math.exp(-TINY_FISH.steeringResponse * dt);
    const swirlDir = range.setting.swirlDirection;
    const cycle = 9 + range.phase * 0.7;

    for (let index = start; index < end; index += 1) {
      const fish = this.fish[index];
      if (fish.fleeDelay >= 0) {
        fish.fleeDelay -= dt;
        if (fish.fleeDelay <= 0) {
          fish.fleeDelay = -1;
          fish.fleeTime = fish.fleeDuration;
        }
      }

      const px = fish.position.x, py = fish.position.y;
      const vx = fish.velocity.x, vy = fish.velocity.y;
      let sepX = 0, sepY = 0, aliX = 0, aliY = 0, cohX = 0, cohY = 0;
      let neighbours = 0;
      for (let other = start; other < end; other += 1) {
        if (other === index) continue;
        const o = this.fish[other];
        const ox = px - o.position.x, oy = py - o.position.y;
        const distance = Math.hypot(ox, oy);
        if (distance <= 0.001 || distance >= neighbourRadius) continue;
        neighbours += 1;
        cohX += o.position.x; cohY += o.position.y;
        const ovMag = Math.hypot(o.velocity.x, o.velocity.y);
        if (ovMag > 0.0001) { const inv = 1 / ovMag; aliX += o.velocity.x * inv; aliY += o.velocity.y * inv; }
        else { aliX += 1; }
        if (distance < separationRadius) {
          const weight = (separationRadius - distance) / separationRadius / distance;
          sepX += ox * weight; sepY += oy * weight;
        }
      }

      const currentSpeed = Math.hypot(vx, vy);
      const fwdX = currentSpeed > 0.0001 ? vx / currentSpeed : schoolForwardX;
      const fwdY = currentSpeed > 0.0001 ? vy / currentSpeed : schoolForwardY;
      // Medaka keep undulating in all three kinematic modes. A common school
      // cadence with individual response lag coordinates speed, not tail phase.
      const beat = ((time + range.phase * 5 + fish.phase * 0.16) % cycle) / cycle;
      fish.swimState = beat < 0.2 ? "accelerate" : beat < 0.8 ? "steady" : "decelerate";
      const socialResponse = fish.swimState === "steady" ? 1.4 : fish.swimState === "accelerate" ? 1 : 0.65;
      if (neighbours > 0) {
        const invN = 1 / neighbours;
        const dx = cohX * invN - px, dy = cohY * invN - py;
        const dm = Math.hypot(dx, dy);
        if (dm > 0.0001) { cohX = dx / dm; cohY = dy / dm; } else { cohX = schoolForwardX; cohY = schoolForwardY; }
        const am = Math.hypot(aliX, aliY);
        if (am > 0.0001) { aliX /= am; aliY /= am; } else { aliX = schoolForwardX; aliY = schoolForwardY; }
      } else {
        const dx = centerX - px, dy = centerY - py;
        const dm = Math.hypot(dx, dy);
        if (dm > 0.0001) { cohX = dx / dm; cohY = dy / dm; } else { cohX = schoolForwardX; cohY = schoolForwardY; }
        aliX = schoolForwardX; aliY = schoolForwardY;
      }

      const fcDx = px - centerX, fcDy = py - centerY;
      const fcM = Math.hypot(fcDx, fcDy);
      const fcX = fcM > 0.0001 ? fcDx / fcM : fwdX;
      const fcY = fcM > 0.0001 ? fcDy / fcM : fwdY;
      const swirlX = -fcY * swirlDir, swirlY = fcX * swirlDir;
      const wanderAngle =
        Math.atan2(fwdY, fwdX) +
        Math.sin(time * 0.62 + fish.phase + range.phase) * 0.58 +
        Math.sin(time * 0.19 + fish.phase * 1.7) * 0.31;
      let steerX = fwdX * 0.82 + Math.cos(wanderAngle) * wanderStrength
        + cohX * cohesionStrength + aliX * (alignmentStrength * socialResponse)
        + sepX * separationStrength + swirlX * swirlStrength;
      let steerY = fwdY * 0.82 + Math.sin(wanderAngle) * wanderStrength
        + cohY * cohesionStrength + aliY * (alignmentStrength * socialResponse)
        + sepY * separationStrength + swirlY * swirlStrength;

      let edgeX = 0, edgeY = 0;
      if (px < margin) edgeX += (margin - px) / edgeScale;
      if (px > CANVAS_WIDTH - margin) edgeX -= (px - (CANVAS_WIDTH - margin)) / edgeScale;
      if (py < margin) edgeY += (margin - py) / edgeScale;
      if (py > CANVAS_HEIGHT - margin) edgeY -= (py - (CANVAS_HEIGHT - margin)) / edgeScale;

      let targetSpeed = fish.cruiseSpeed * (fish.swimState === "accelerate"
        ? 1 + speedVariation * 0.6
        : fish.swimState === "decelerate" ? Math.max(0.35, 1 - speedVariation) : 1);
      if (fish.swimState === "steady" && neighbours > 0) {
        targetSpeed += (avgSpeed - targetSpeed) * 0.35;
      }
      if (fish.fleeTime > 0) {
        fish.fleeTime = Math.max(0, fish.fleeTime - dt);
        const adx = px - this.callPoint.x, ady = py - this.callPoint.y;
        const am = Math.hypot(adx, ady);
        const awayX = am > 0.0001 ? adx / am : fwdX;
        const awayY = am > 0.0001 ? ady / am : fwdY;
        const sdx = centerX - this.callPoint.x, sdy = centerY - this.callPoint.y;
        const sm = Math.hypot(sdx, sdy);
        const sAwayX = sm > 0.0001 ? sdx / sm : awayX;
        const sAwayY = sm > 0.0001 ? sdy / sm : awayY;
        steerX = awayX * fleeDirStrength + (sAwayX + aliX) * fleeSchoolStrength + sepX * separationStrength;
        steerY = awayY * fleeDirStrength + (sAwayY + aliY) * fleeSchoolStrength + sepY * separationStrength;
        const fleeSpeed = fleeSpeed0 + fleeSpeedSpan * (0.5 + Math.sin(fish.phase) * 0.5);
        targetSpeed += (fleeSpeed + fleeImpulse - targetSpeed) * Math.min(1, fish.fleeTime / 0.55);
      }
      steerX += edgeX * edgeStrength;
      steerY += edgeY * edgeStrength;
      const lookX = px + vx * 0.2, lookY = py + vy * 0.2, avoidR = fish.bodyWidth + 1;
      for (let a = 0; a < avoid.length; a++) {
        const av = avoid[a].avoidance(lookX, lookY, avoidR);
        steerX += av.x; steerY += av.y;
      }

      const steerMag = Math.hypot(steerX, steerY);
      const desX = steerMag > 0.0001 ? steerX / steerMag : fwdX;
      const desY = steerMag > 0.0001 ? steerY / steerMag : fwdY;
      const currentHeading = Math.atan2(vy, vx);
      const desiredHeading = Math.atan2(desY, desX);
      const headingStep = clamp(wrapAngle(desiredHeading - currentHeading), -maxTurnStep, maxTurnStep);
      const nextHeading = currentHeading + headingStep;
      const nextSpeed = currentSpeed + (targetSpeed - currentSpeed) * response;
      const nvx = Math.cos(nextHeading) * nextSpeed, nvy = Math.sin(nextHeading) * nextSpeed;
      fish.velocity.x = nvx; fish.velocity.y = nvy;
      fish.position.x = px + nvx * dt; fish.position.y = py + nvy * dt;
      fish.tailPhase += Math.PI * 2 * (2.8 + nextSpeed / Math.max(fish.bodyLength, 1) * 0.55) * dt;
    }
  }
}
