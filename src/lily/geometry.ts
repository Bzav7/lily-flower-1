import * as THREE from 'three';
import { createRng, type Rng } from './prng';
import type { LilyGenome } from './genome';

export interface LilyParticleCloud {
  geometry: THREE.BufferGeometry;
  particleCount: number;
  boundingRadius: number;
  visualCenterY: number;
}

interface CurveSample {
  r: number;
  z: number;
  dr: number;
  dz: number;
  nr: number;
  nz: number;
}

const CURVE_STEPS = 96;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Integrates an arc-length-preserving longitudinal profile curve for a tepal
 * in its local radial-axial (r, z) plane.
 */
function buildTepalCurve(
  length: number,
  openness: number,
  recurve: number,
  tubeLength: number,
  isBud: boolean,
  isInner: boolean,
  budOpenness = 0.1,
): CurveSample[] {
  const table: CurveSample[] = new Array(CURVE_STEPS + 1);
  const ds = 1 / CURVE_STEPS;
  let r = isInner ? 0.03 : 0.055;
  let z = isInner ? 0.032 : 0.0;

  for (let i = 0; i <= CURVE_STEPS; i++) {
    const s = i * ds;
    let theta: number;

    if (isBud) {
      // Closed pointed lily bud: gently swells at mid-belly then converges inward at apex
      const swell = (0.36 + budOpenness * 0.45) * Math.sin(Math.PI * Math.pow(s, 0.85));
      const closeIn = (0.46 - budOpenness * 0.52) * Math.pow(s, 1.55);
      theta = swell - closeIn + (isInner ? -0.04 : 0.03);
    } else {
      // Real lily tepal: starts inside short throat funnel, opens smoothly, then curls back
      const tubeFactor = smoothstep(0.0, Math.max(0.08, tubeLength), s);
      const throatAngle = 0.24 * (s / Math.max(0.08, tubeLength));
      const openBase = 0.24 + openness * 1.12 * Math.pow(tubeFactor, 0.9);
      const innerTighten = isInner ? -0.065 : 0.055;
      const recurveEnv = Math.pow(smoothstep(0.24, 1.0, s), 1.55);
      theta =
        (1 - tubeFactor) * throatAngle +
        tubeFactor * (openBase + innerTighten) +
        recurve * recurveEnv;
    }

    const dr = Math.sin(theta);
    const dz = Math.cos(theta);
    // Inward-facing normal in (r, z) plane
    const nr = -dz;
    const nz = dr;

    table[i] = { r, z, dr, dz, nr, nz };

    if (i < CURVE_STEPS) {
      const stepLen = length * ds;
      r += dr * stepLen;
      z += dz * stepLen;
    }
  }

  return table;
}

function sampleCurve(table: CurveSample[], u: number): CurveSample {
  const scaled = clamp(u, 0, 1) * CURVE_STEPS;
  const idx = Math.min(CURVE_STEPS - 1, Math.floor(scaled));
  const frac = scaled - idx;
  const a = table[idx];
  const b = table[idx + 1];
  return {
    r: a.r + (b.r - a.r) * frac,
    z: a.z + (b.z - a.z) * frac,
    dr: a.dr + (b.dr - a.dr) * frac,
    dz: a.dz + (b.dz - a.dz) * frac,
    nr: a.nr + (b.nr - a.nr) * frac,
    nz: a.nz + (b.nz - a.nz) * frac,
  };
}

function evalTepalHalfWidth(
  u: number,
  maxWidth: number,
  widthPeakPos: number,
  tipSharpness: number,
): number {
  const safeU = clamp(u, 0.0001, 0.9999);
  const peakExp = Math.log(0.5) / Math.log(clamp(widthPeakPos, 0.22, 0.68));
  const warped = Math.pow(safeU, peakExp);
  // Lush curved Lilium cheek profile tapering smoothly to an acuminate tip
  const body = Math.pow(Math.max(0, Math.sin(Math.PI * warped)), 0.56 + 0.24 * tipSharpness);
  const claw = 0.085 * Math.pow(1 - safeU, 3.8);
  return maxWidth * 0.5 * (body + claw);
}

interface StemFrame {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  binormal: THREE.Vector3;
}

function createStemEvaluator(genome: LilyGenome) {
  const headDirX = Math.cos(genome.headAzimuth) * Math.sin(genome.headTilt);
  const headDirZ = Math.sin(genome.headAzimuth) * Math.sin(genome.headTilt);
  const yBase = -genome.stemHeight * 0.58;

  const evalPos = (t: number, out = new THREE.Vector3()): THREE.Vector3 => {
    const s = clamp(t, 0, 1);
    const neckBend = smoothstep(0.76, 1.0, s);
    const bendAmp = 0.26 * neckBend * neckBend;

    const x =
      genome.stemArchX * Math.sin(s * Math.PI * 0.92) +
      genome.stemArchX * 0.22 * s * s +
      headDirX * bendAmp;
    const z =
      genome.stemArchZ * Math.sin(s * Math.PI * 0.86) +
      genome.stemArchZ * 0.2 * s * s +
      headDirZ * bendAmp;
    const y = yBase + s * genome.stemHeight;

    return out.set(x, y, z);
  };

  const evalFrame = (t: number): StemFrame => {
    const eps = 0.003;
    const p = evalPos(t);
    const p0 = evalPos(Math.max(0, t - eps));
    const p1 = evalPos(Math.min(1, t + eps));
    const tangent = p1.sub(p0).normalize();
    const ref = Math.abs(tangent.x) < 0.85 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const binormal = new THREE.Vector3().crossVectors(tangent, ref).normalize();
    const normal = new THREE.Vector3().crossVectors(binormal, tangent).normalize();
    return { pos: p, tangent, normal, binormal };
  };

  return { evalPos, evalFrame, yBase };
}

class ParticleBuilder {
  private readonly capacity: number;
  readonly targetPos: Float32Array;
  readonly budPos: Float32Array;
  readonly startPos: Float32Array;
  readonly colors: Float32Array;
  readonly meta: Float32Array; // size, delay, phase, role
  readonly bloomTiming: Float32Array; // uCoord, alpha, twinkle
  count = 0;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.targetPos = new Float32Array(capacity * 3);
    this.budPos = new Float32Array(capacity * 3);
    this.startPos = new Float32Array(capacity * 3);
    this.colors = new Float32Array(capacity * 3);
    this.meta = new Float32Array(capacity * 4);
    this.bloomTiming = new Float32Array(capacity * 3);
  }

  push(
    tx: number,
    ty: number,
    tz: number,
    bx: number,
    by: number,
    bz: number,
    sx: number,
    sy: number,
    sz: number,
    r: number,
    g: number,
    b: number,
    size: number,
    delay: number,
    phase: number,
    role: number,
    uCoord: number,
    alpha: number,
    twinkle: number,
  ): void {
    if (this.count >= this.capacity) return;
    const i3 = this.count * 3;
    const i4 = this.count * 4;

    this.targetPos[i3] = tx;
    this.targetPos[i3 + 1] = ty;
    this.targetPos[i3 + 2] = tz;

    this.budPos[i3] = bx;
    this.budPos[i3 + 1] = by;
    this.budPos[i3 + 2] = bz;

    this.startPos[i3] = sx;
    this.startPos[i3 + 1] = sy;
    this.startPos[i3 + 2] = sz;

    this.colors[i3] = r;
    this.colors[i3 + 1] = g;
    this.colors[i3 + 2] = b;

    this.meta[i4] = size;
    this.meta[i4 + 1] = delay;
    this.meta[i4 + 2] = phase;
    this.meta[i4 + 3] = role;

    this.bloomTiming[i3] = uCoord;
    this.bloomTiming[i3 + 1] = alpha;
    this.bloomTiming[i3 + 2] = twinkle;

    this.count++;
  }
}

function computeStartOrigin(
  genome: LilyGenome,
  rng: Rng,
  tx: number,
  ty: number,
  tz: number,
  role: number,
  yBase: number,
): [number, number, number] {
  if (genome.formationStyle === 'botanical-growth') {
    const angle = rng.range(0, Math.PI * 2);
    const radius = role === 0 ? rng.range(0.08, 0.45) : rng.range(0.28, 1.35);
    const drop = role === 0 ? rng.range(0.35, 1.05) : rng.range(0.65, 1.85);
    return [
      tx * 0.25 + Math.cos(angle) * radius,
      Math.max(yBase - 0.5, ty - drop),
      tz * 0.25 + Math.sin(angle) * radius,
    ];
  }

  if (genome.formationStyle === 'vortex-bloom') {
    const angle = Math.atan2(tz, tx) + rng.range(1.6, 3.8);
    const radius = Math.hypot(tx, tz) + rng.range(1.1, 2.8);
    return [
      Math.cos(angle) * radius,
      ty - rng.range(0.8, 2.2),
      Math.sin(angle) * radius,
    ];
  }

  // constellation-coalesce: gathers gracefully from an ethereal luminous nebula
  const theta = rng.range(0, Math.PI * 2);
  const phi = Math.acos(rng.range(-0.85, 0.85));
  const dist = rng.range(2.6, 5.2);
  return [
    tx * 0.35 + Math.sin(phi) * Math.cos(theta) * dist,
    ty * 0.35 + Math.cos(phi) * dist * 0.85,
    tz * 0.35 + Math.sin(phi) * Math.sin(theta) * dist,
  ];
}

function createHeadBasis(tilt: number, azimuth: number) {
  const headUp = new THREE.Vector3(
    Math.cos(azimuth) * Math.sin(tilt),
    Math.cos(tilt),
    Math.sin(azimuth) * Math.sin(tilt),
  ).normalize();
  const worldRef = Math.abs(headUp.y) < 0.92 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const headRight = new THREE.Vector3().crossVectors(worldRef, headUp).normalize();
  const headForward = new THREE.Vector3().crossVectors(headUp, headRight).normalize();
  return { headUp, headRight, headForward };
}

export function generateLilyParticles(genome: LilyGenome): LilyParticleCloud {
  const rng = createRng(genome.seed ^ 0x51a7c9e3);
  const { palette } = genome;

  const stemCount = 5400;
  const leafTotalCount = 12200;
  const budParticlesEach = 2100;
  const petalTotalCount = 34800;
  const stamenTotalCount = 4600;
  const ambientCount = genome.ambientMoteCount;

  const maxCapacity =
    stemCount +
    leafTotalCount +
    genome.secondaryBudCount * budParticlesEach +
    petalTotalCount +
    stamenTotalCount +
    ambientCount +
    1500;

  const builder = new ParticleBuilder(maxCapacity);
  const stem = createStemEvaluator(genome);
  const tmpColor = new THREE.Color();

  // =========================================================================
  // 1. ARCHING BOTANICAL STEM & RECEPTACLE
  // =========================================================================
  const ridgeCount = 16;
  for (let i = 0; i < stemCount; i++) {
    const t = Math.pow(rng.next(), 0.96);
    const frame = stem.evalFrame(t);

    // Slight swelling at receptacle crown (t > 0.92)
    const receptacleSwell = smoothstep(0.91, 1.0, t) * 0.65;
    const baseRadius = genome.stemRadius * (1.16 - 0.36 * t + receptacleSwell);

    let theta: number;
    let radialRatio: number;
    let isFiber = false;

    if (rng.chance(0.58)) {
      // Longitudinal fibrous lines along the stalk
      const ridgeIdx = rng.int(0, ridgeCount - 1);
      theta = (ridgeIdx / ridgeCount) * Math.PI * 2 + t * 0.75 + rng.gaussian() * 0.045;
      radialRatio = rng.range(0.88, 1.03);
      isFiber = true;
    } else {
      theta = rng.range(0, Math.PI * 2);
      radialRatio = Math.sqrt(rng.range(0.18, 1.0));
    }

    // Soft root veil feathering at very bottom of stem
    const rootFade = smoothstep(0.0, 0.14, t);
    const rootMistSpread = (1 - rootFade) * rng.range(0.0, 0.24);
    const rLocal = baseRadius * radialRatio + rootMistSpread;

    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const px = frame.pos.x + (frame.normal.x * cosT + frame.binormal.x * sinT) * rLocal;
    const py = frame.pos.y + (frame.normal.y * cosT + frame.binormal.y * sinT) * rLocal;
    const pz = frame.pos.z + (frame.normal.z * cosT + frame.binormal.z * sinT) * rLocal;

    tmpColor.copy(palette.stemBase).lerp(palette.stemUpper, t);
    if (t > 0.93) {
      tmpColor.lerp(palette.throat, smoothstep(0.93, 1.0, t) * 0.32);
    }

    const lumBoost = (isFiber ? 1.24 : 0.86) * (0.5 + 0.5 * rootFade) * (0.86 + 0.2 * genome.glowIntensity);
    const [sx, sy, sz] = computeStartOrigin(genome, rng, px, py, pz, 0, stem.yBase);

    builder.push(
      px,
      py,
      pz,
      px,
      py,
      pz,
      sx,
      sy,
      sz,
      tmpColor.r * lumBoost,
      tmpColor.g * lumBoost,
      tmpColor.b * lumBoost,
      rng.range(1.85, isFiber ? 3.05 : 2.6) * genome.particleSizeScale,
      t * 0.26 + rng.range(0, 0.03),
      rng.range(0, Math.PI * 2),
      0,
      t,
      (isFiber ? 0.34 : 0.22) * (0.2 + 0.8 * rootFade),
      isFiber ? 0.14 : 0.06,
    );
  }

  // =========================================================================
  // 2. WHORLED / SPIRAL LANCE-SHAPED LILY LEAVES
  // =========================================================================
  const perLeafCount = Math.floor(leafTotalCount / genome.leafCount);
  const goldenAngle = 2.3999632297;
  const leafBaseAngle = rng.range(0, Math.PI * 2);

  for (let li = 0; li < genome.leafCount; li++) {
    const frac = genome.leafCount > 1 ? li / (genome.leafCount - 1) : 0.5;
    let attachT: number;
    let azimuth: number;

    if (genome.leafArrangement === 'whorled') {
      const whorlCount = Math.max(2, Math.round(genome.leafCount / 5));
      const whorlIdx = Math.floor((li / genome.leafCount) * whorlCount);
      const inWhorl = li - Math.floor((whorlIdx * genome.leafCount) / whorlCount);
      const whorlSize =
        Math.floor(((whorlIdx + 1) * genome.leafCount) / whorlCount) -
        Math.floor((whorlIdx * genome.leafCount) / whorlCount);
      const whorlT =
        genome.leafElevationStart +
        (whorlIdx / Math.max(1, whorlCount - 1)) * (genome.leafElevationEnd - genome.leafElevationStart);
      attachT = clamp(whorlT + rng.range(-0.025, 0.025), 0.14, 0.84);
      azimuth =
        leafBaseAngle +
        whorlIdx * 0.62 +
        (inWhorl / Math.max(1, whorlSize)) * Math.PI * 2 +
        rng.range(-0.16, 0.16);
    } else if (genome.leafArrangement === 'tiered') {
      const tier = Math.floor(li / 2);
      const side = li % 2;
      attachT =
        genome.leafElevationStart +
        frac * (genome.leafElevationEnd - genome.leafElevationStart) +
        rng.range(-0.02, 0.02);
      azimuth = leafBaseAngle + tier * 1.18 + side * Math.PI + rng.range(-0.22, 0.22);
    } else {
      attachT =
        genome.leafElevationStart +
        frac * (genome.leafElevationEnd - genome.leafElevationStart);
      azimuth = leafBaseAngle + li * goldenAngle + rng.range(-0.14, 0.14);
    }

    const frame = stem.evalFrame(attachT);
    const sizeBell = 0.62 + 0.48 * Math.sin(Math.PI * (0.14 + frac * 0.74));
    const leafLen = genome.leafLength * sizeBell * rng.range(0.84, 1.16);
    const leafWid = genome.leafWidth * sizeBell * rng.range(0.86, 1.15);
    const leafDroop = genome.leafDroop * rng.range(0.76, 1.28);
    const launchLift = rng.range(0.45, 0.92) * (1 - 0.25 * frac);
    const leafTwist = genome.leafTwist * rng.range(0.6, 1.35) * (li % 2 === 0 ? 1 : -1);

    // Outward direction perpendicular to stem tangent
    const outDir = new THREE.Vector3()
      .addScaledVector(frame.normal, Math.cos(azimuth))
      .addScaledVector(frame.binormal, Math.sin(azimuth))
      .normalize();
    const sideDir = new THREE.Vector3().crossVectors(frame.tangent, outDir).normalize();
    const upDir = frame.tangent.clone();
    const leafStart = frame.pos.clone().addScaledVector(outDir, genome.stemRadius * 0.85);

    const leafVeinCount = 5;
    const leafDelayBase = 0.12 + attachT * 0.34;

    for (let j = 0; j < perLeafCount; j++) {
      const sampleRoll = rng.next();
      let u: number;
      let v: number;
      let isEdge = false;
      let isMidrib = false;
      let isVein = false;

      if (sampleRoll < 0.2) {
        // Central midrib vein
        u = Math.pow(rng.next(), 0.88);
        v = rng.gaussian() * 0.055;
        isMidrib = true;
      } else if (sampleRoll < 0.42) {
        // Crisp luminous blade edges
        u = Math.pow(rng.next(), 0.9);
        v = (rng.chance(0.5) ? 1 : -1) * rng.range(0.92, 1.0);
        isEdge = true;
      } else if (sampleRoll < 0.66) {
        // Parallel monocot leaf veins
        u = Math.pow(rng.next(), 0.92);
        const veinIdx = rng.int(1, leafVeinCount) - (leafVeinCount + 1) * 0.5;
        v = (veinIdx / ((leafVeinCount + 1) * 0.5)) * 0.84 + rng.gaussian() * 0.032;
        isVein = true;
      } else {
        // Smooth velvet surface fill
        u = Math.pow(rng.next(), 0.92);
        v = rng.range(-1, 1);
      }
      v = clamp(v, -1, 1);

      // Lanceolate width curve
      const halfW =
        leafWid * 0.5 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(u, 0.7))), 0.92) +
        0.015 * (1 - u);

      // Arching parabolic leaf spine
      const forwardDist = u * leafLen;
      const verticalArch = launchLift * leafLen * Math.sin(u * Math.PI * 0.62) - leafDroop * leafLen * u * u * 0.68;

      // Subtle V-cup & blade twist
      const twistAngle = leafTwist * u;
      const cosTw = Math.cos(twistAngle);
      const sinTw = Math.sin(twistAngle);
      const cupLift = (0.065 * Math.abs(v) - 0.025 * (1 - v * v)) * leafWid * Math.sin(Math.PI * u);

      const latOffset = v * halfW;
      const twistedSideX = sideDir.x * cosTw + upDir.x * sinTw;
      const twistedSideY = sideDir.y * cosTw + upDir.y * sinTw;
      const twistedSideZ = sideDir.z * cosTw + upDir.z * sinTw;

      const twistedUpX = upDir.x * cosTw - sideDir.x * sinTw;
      const twistedUpY = upDir.y * cosTw - sideDir.y * sinTw;
      const twistedUpZ = upDir.z * cosTw - sideDir.z * sinTw;

      const px =
        leafStart.x +
        outDir.x * forwardDist +
        upDir.x * verticalArch +
        twistedSideX * latOffset +
        twistedUpX * cupLift;
      const py =
        leafStart.y +
        outDir.y * forwardDist +
        upDir.y * verticalArch +
        twistedSideY * latOffset +
        twistedUpY * cupLift;
      const pz =
        leafStart.z +
        outDir.z * forwardDist +
        upDir.z * verticalArch +
        twistedSideZ * latOffset +
        twistedUpZ * cupLift;

      // Rich chlorophyll gradient: dark jade base -> lush green mid -> luminous dew tip
      if (u < 0.55) {
        tmpColor.copy(palette.leafBase).lerp(palette.leafMid, u / 0.55);
      } else {
        tmpColor.copy(palette.leafMid).lerp(palette.leafTip, (u - 0.55) / 0.45);
      }

      let lum = 0.92 + 0.34 * u;
      if (isMidrib) lum *= 1.32;
      else if (isEdge) lum *= 1.26;
      else if (isVein) lum *= 1.12;
      lum *= 0.88 + 0.2 * genome.glowIntensity;

      const [sx, sy, sz] = computeStartOrigin(genome, rng, px, py, pz, 1, stem.yBase);
      const pSize =
        (isMidrib || isEdge ? rng.range(2.05, 3.2) : rng.range(1.75, 2.8)) *
        genome.particleSizeScale;
      const nodeCalm = 0.48 + 0.52 * smoothstep(0.0, 0.15, u);

      builder.push(
        px,
        py,
        pz,
        px,
        py,
        pz,
        sx,
        sy,
        sz,
        tmpColor.r * lum,
        tmpColor.g * lum,
        tmpColor.b * lum,
        pSize,
        leafDelayBase + u * 0.14 + rng.range(0, 0.025),
        rng.range(0, Math.PI * 2),
        1,
        u,
        (isEdge || isMidrib ? 0.35 : isVein ? 0.27 : 0.2) * nodeCalm,
        isEdge ? 0.22 : isMidrib ? 0.16 : 0.08,
      );
    }
  }

  // =========================================================================
  // 3. SECONDARY SIDE LILY BUDS ON DELICATE PEDICELS
  // =========================================================================
  for (let bi = 0; bi < genome.secondaryBudCount; bi++) {
    const budAttachT = bi === 0 ? rng.range(0.72, 0.8) : rng.range(0.81, 0.88);
    const frame = stem.evalFrame(budAttachT);
    const budAz = genome.headAzimuth + (bi === 0 ? 1 : -1) * rng.range(1.65, 2.55);
    const budOut = new THREE.Vector3()
      .addScaledVector(frame.normal, Math.cos(budAz))
      .addScaledVector(frame.binormal, Math.sin(budAz))
      .normalize();

    const pedicelLen = rng.range(0.68, 1.12);
    const pedicelLift = rng.range(0.45, 0.85);
    const pedicelCount = 420;
    const pedicelTip = new THREE.Vector3();

    const evalPedicel = (s: number, out = new THREE.Vector3()): THREE.Vector3 => {
      const arch = Math.sin(s * Math.PI * 0.65) * pedicelLift;
      return out
        .copy(frame.pos)
        .addScaledVector(budOut, s * pedicelLen)
        .addScaledVector(frame.tangent, arch + s * 0.32);
    };
    evalPedicel(1, pedicelTip);
    const pedicelPrev = evalPedicel(0.92);
    const budAxis = pedicelTip.clone().sub(pedicelPrev).normalize();
    const budRef = Math.abs(budAxis.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const budRight = new THREE.Vector3().crossVectors(budRef, budAxis).normalize();
    const budForward = new THREE.Vector3().crossVectors(budAxis, budRight).normalize();

    // Pedicel particles
    for (let pi = 0; pi < pedicelCount; pi++) {
      const s = rng.next();
      const pt = evalPedicel(s);
      const ang = rng.range(0, Math.PI * 2);
      const rad = genome.stemRadius * 0.45 * (1 - 0.25 * s);
      const px = pt.x + (budRight.x * Math.cos(ang) + budForward.x * Math.sin(ang)) * rad;
      const py = pt.y + (budRight.y * Math.cos(ang) + budForward.y * Math.sin(ang)) * rad;
      const pz = pt.z + (budRight.z * Math.cos(ang) + budForward.z * Math.sin(ang)) * rad;

      tmpColor.copy(palette.stemUpper).lerp(palette.leafTip, s * 0.4);
      const lum = 0.96 + 0.22 * genome.glowIntensity;
      const [sx, sy, sz] = computeStartOrigin(genome, rng, px, py, pz, 2, stem.yBase);
      builder.push(
        px,
        py,
        pz,
        px,
        py,
        pz,
        sx,
        sy,
        sz,
        tmpColor.r * lum,
        tmpColor.g * lum,
        tmpColor.b * lum,
        rng.range(1.75, 2.75) * genome.particleSizeScale,
        0.26 + s * 0.14,
        rng.range(0, Math.PI * 2),
        2,
        s,
        0.32,
        0.1,
      );
    }

    // Closed sculpted 6-ribbed side bud
    const budLen = genome.petalLength * rng.range(0.38, 0.5);
    const budWid = genome.petalWidth * rng.range(0.32, 0.42);
    const budBodyCount = budParticlesEach - pedicelCount;
    const budCurve = buildTepalCurve(
      budLen,
      0.2,
      0,
      0.2,
      true,
      false,
      genome.budOpenness,
    );

    for (let k = 0; k < budBodyCount; k++) {
      const petalIdx = k % 6;
      const baseAng = (petalIdx / 6) * Math.PI * 2 + (petalIdx % 2) * 0.08;
      const u = Math.pow(rng.next(), 0.9);
      const isRib = rng.chance(0.34);
      const v = isRib
        ? rng.chance(0.5)
          ? rng.gaussian() * 0.08
          : (rng.chance(0.5) ? 1 : -1) * rng.range(0.92, 1.0)
        : rng.range(-1, 1);
      const vc = clamp(v, -1, 1);

      const sample = sampleCurve(budCurve, u);
      const halfW = evalTepalHalfWidth(u, budWid, 0.42, 0.95) * 0.72;
      const cup = 0.05 * (1 - vc * vc) * Math.sin(Math.PI * u);

      const cosA = Math.cos(baseAng);
      const sinA = Math.sin(baseAng);
      const radDirX = budRight.x * cosA + budForward.x * sinA;
      const radDirY = budRight.y * cosA + budForward.y * sinA;
      const radDirZ = budRight.z * cosA + budForward.z * sinA;

      const latDirX = -budRight.x * sinA + budForward.x * cosA;
      const latDirY = -budRight.y * sinA + budForward.y * cosA;
      const latDirZ = -budRight.z * sinA + budForward.z * cosA;

      const rr = Math.max(0.008, sample.r + sample.nr * cup);
      const zz = sample.z + sample.nz * cup;

      const px = budTipPos(pedicelTip.x, radDirX, budAxis.x, latDirX, rr, zz, vc * halfW);
      const py = budTipPos(pedicelTip.y, radDirY, budAxis.y, latDirY, rr, zz, vc * halfW);
      const pz = budTipPos(pedicelTip.z, radDirZ, budAxis.z, latDirZ, rr, zz, vc * halfW);

      // Green calyx base transitioning into main flower's petal color & glowing tip
      if (u < 0.36) {
        tmpColor.copy(palette.stemUpper).lerp(palette.petalPrimary, smoothstep(0.08, 0.36, u));
      } else {
        tmpColor.copy(palette.petalPrimary).lerp(palette.petalEdge, smoothstep(0.42, 0.96, u) * 0.75);
      }
      const lum = (isRib ? 1.32 : 0.96) * (0.86 + 0.22 * genome.glowIntensity);
      const [sx, sy, sz] = computeStartOrigin(genome, rng, px, py, pz, 2, stem.yBase);

      builder.push(
        px,
        py,
        pz,
        px,
        py,
        pz,
        sx,
        sy,
        sz,
        tmpColor.r * lum,
        tmpColor.g * lum,
        tmpColor.b * lum,
        rng.range(1.85, isRib ? 3.05 : 2.6) * genome.particleSizeScale,
        0.34 + u * 0.16 + bi * 0.04,
        rng.range(0, Math.PI * 2),
        2,
        u,
        isRib ? 0.36 : 0.23,
        isRib ? 0.22 : 0.09,
      );
    }
  }

  // =========================================================================
  // 4. MAIN LILY BLOSSOM — 6 (OR N) SCULPTED 3D TEPALS WITH BUD-TO-BLOOM MORPH
  // =========================================================================
  const crownPos = stem.evalPos(1.0);
  const { headUp, headRight, headForward } = createHeadBasis(genome.headTilt, genome.headAzimuth);
  const perPetalCount = Math.floor(petalTotalCount / genome.petalCount);

  for (let pIdx = 0; pIdx < genome.petalCount; pIdx++) {
    const isInner = pIdx % 2 === 1;
    const baseAngle =
      (pIdx / genome.petalCount) * Math.PI * 2 + rng.range(-0.045, 0.045);

    // Subtle organic variation between individual petals
    const pLen = genome.petalLength * (isInner ? 0.97 : 1.02) * rng.range(0.95, 1.05);
    const pWid =
      genome.petalWidth *
      (isInner ? genome.innerWidthRatio : 0.92) *
      rng.range(0.94, 1.06);
    const pOpen = genome.openness * rng.range(0.94, 1.06);
    const pRecurve = genome.recurve * rng.range(0.92, 1.08);
    const pRuffle = genome.ruffleAmplitude * (isInner ? 1.15 : 0.85);
    const pTwist = genome.petalTwist + rng.range(-0.05, 0.05);

    const bloomCurve = buildTepalCurve(pLen, pOpen, pRecurve, genome.tubeLength, false, isInner);
    const budCurve = buildTepalCurve(pLen * 0.96, pOpen, pRecurve, genome.tubeLength, true, isInner, 0.06);

    // Precompute petal-specific organic spot centers in (u, v) space
    const spotCount = Math.round(14 + genome.spotIntensity * 28);
    const spots: Array<{ u: number; v: number; rU: number; rV: number }> = [];
    for (let si = 0; si < spotCount; si++) {
      const su = rng.range(0.08, genome.spotReach);
      // Spots cluster slightly tighter near midrib & lower throat
      const maxSpread = 0.68 * Math.sin(Math.PI * clamp(su / Math.max(0.2, genome.spotReach), 0.1, 0.95));
      const sv = rng.gaussian() * 0.34 * maxSpread;
      if (Math.abs(sv) < 0.78) {
        spots.push({
          u: su,
          v: sv,
          rU: rng.range(0.014, 0.032),
          rV: rng.range(0.042, 0.092),
        });
      }
    }

    const cosA = Math.cos(baseAngle);
    const sinA = Math.sin(baseAngle);
    const radDirX = headRight.x * cosA + headForward.x * sinA;
    const radDirY = headRight.y * cosA + headForward.y * sinA;
    const radDirZ = headRight.z * cosA + headForward.z * sinA;

    const latDirX = -headRight.x * sinA + headForward.x * cosA;
    const latDirY = -headRight.y * sinA + headForward.y * cosA;
    const latDirZ = -headRight.z * sinA + headForward.z * cosA;

    const evalLocalWorld = (
      curve: CurveSample[],
      u: number,
      v: number,
      bloomFrac: number,
      papillaLift: number,
    ): [number, number, number] => {
      const c = sampleCurve(curve, u);
      const halfW =
        evalTepalHalfWidth(u, pWid, genome.widthPeakPos, genome.tipSharpness) *
        (0.7 + 0.3 * bloomFrac);

      const env = Math.sin(Math.PI * u);
      // Authentic lily trough: slightly cupped concave center, slight cheek arch, keel on back
      const cup =
        genome.cupDepth *
        halfW *
        (0.58 * v * v - 0.18 * Math.cos(Math.PI * v)) *
        env *
        (0.32 + 0.68 * bloomFrac);
      const keel = -0.04 * Math.exp(-v * v * 20) * env;
      const ruffle =
        pRuffle *
        Math.sin(genome.ruffleFrequency * Math.PI * u + pIdx * 1.45) *
        Math.pow(Math.abs(v), 2.1) *
        env *
        bloomFrac;

      const normalDisp = cup + keel + ruffle + papillaLift;
      const twist = pTwist * Math.pow(u, 1.35) * bloomFrac;
      const cosTw = Math.cos(twist);
      const sinTw = Math.sin(twist);

      const latRaw = v * halfW;
      const lat = latRaw * cosTw - normalDisp * sinTw;
      const nrm = latRaw * sinTw + normalDisp * cosTw;

      const rFinal = c.r + c.nr * nrm;
      const zFinal = c.z + c.nz * nrm;

      return [
        crownPos.x + radDirX * rFinal + headUp.x * zFinal + latDirX * lat,
        crownPos.y + radDirY * rFinal + headUp.y * zFinal + latDirY * lat,
        crownPos.z + radDirZ * rFinal + headUp.z * zFinal + latDirZ * lat,
      ];
    };

    const role = isInner ? 4 : 3;
    const petalDelayBase = isInner ? 0.34 : 0.28;

    for (let j = 0; j < perPetalCount; j++) {
      const roll = rng.next();
      let u: number;
      let v: number;
      let isEdge = false;
      let isVein = false;
      let isMidrib = false;
      let isSpotSample = false;

      if (roll < 0.15) {
        // Luminous ruffled petal margin / silhouette rim
        u = Math.pow(rng.next(), 0.78);
        v = (rng.chance(0.5) ? 1 : -1) * rng.range(0.94, 1.0);
        isEdge = true;
      } else if (roll < 0.42) {
        // Sculpted longitudinal botanical veins curving from throat to tip
        u = Math.pow(rng.next(), 0.76);
        const halfV = Math.floor(genome.veinCount / 2);
        const veinIdx = rng.int(-halfV, halfV);
        if (veinIdx === 0) {
          isMidrib = true;
          v = rng.gaussian() * 0.038;
        } else {
          isVein = true;
          const vNorm = veinIdx / Math.max(1, halfV + 0.35);
          // Veins converge subtly toward the throat and tip
          const convergence = 0.86 + 0.14 * Math.sin(Math.PI * u);
          v = vNorm * convergence + rng.gaussian() * 0.022;
        }
      } else if (roll < 0.53 && genome.spotIntensity > 0.15 && spots.length > 0) {
        // Targeted papillae / botanical freckle clusters in throat & mid-blade
        const sp = rng.pick(spots);
        u = clamp(sp.u + rng.gaussian() * sp.rU * 0.52, 0.06, 0.88);
        v = clamp(sp.v + rng.gaussian() * sp.rV * 0.52, -0.88, 0.88);
        isSpotSample = true;
      } else {
        // Silky translucent petal lamina surface (area-balanced away from narrow base)
        u = Math.pow(rng.next(), 0.72);
        v = rng.range(-1, 1);
      }

      v = clamp(v, -1, 1);

      // Evaluate botanical spot weight even for surface particles
      let spotStrength = isSpotSample ? 0.92 : 0;
      if (!isSpotSample && genome.spotIntensity > 0.15 && u < genome.spotReach + 0.08 && Math.abs(v) < 0.8) {
        for (let si = 0; si < spots.length; si++) {
          const sp = spots[si];
          const du = (u - sp.u) / sp.rU;
          const dv = (v - sp.v) / sp.rV;
          const d2 = du * du + dv * dv;
          if (d2 < 1.35) {
            spotStrength = Math.max(spotStrength, (1 - d2 / 1.35) * genome.spotIntensity);
          }
        }
      }

      const papillaLift = spotStrength > 0.25 ? 0.026 * spotStrength : 0;

      const [tx, ty, tz] = evalLocalWorld(bloomCurve, u, v, 1.0, papillaLift);
      const [bx, by, bz] = evalLocalWorld(budCurve, u, v, 0.0, papillaLift * 0.4);
      const [sx, sy, sz] = computeStartOrigin(genome, rng, bx, by, bz, role, stem.yBase);

      // Multi-zone botanical petal color painting
      const throatBlend = 1 - smoothstep(0.02, 0.28, u);
      const midBlend = smoothstep(0.18, 0.78, u);
      const edgeProx = Math.max(smoothstep(0.72, 1.0, Math.abs(v)), smoothstep(0.82, 1.0, u));
      const stripeWeight =
        genome.midribStripeStrength *
        Math.exp(-v * v * 20) *
        Math.sin(Math.PI * Math.pow(u, 0.82));

      tmpColor.copy(palette.petalPrimary).lerp(palette.petalSecondary, midBlend);
      tmpColor.lerp(palette.midribStripe, clamp(stripeWeight * 0.85, 0, 0.9));
      tmpColor.lerp(palette.throat, throatBlend * 0.88);
      tmpColor.lerp(palette.petalEdge, edgeProx * (isEdge ? 0.92 : 0.62));

      if (spotStrength > 0.18) {
        tmpColor.lerp(palette.spot, clamp(spotStrength * 0.92, 0, 0.94));
      }

      // Calibrated HDR radiance: luminous stained-glass silk petals with crisp glowing edges & veins
      const baseCalm = 0.34 + 0.66 * smoothstep(0.0, 0.22, u);
      let radiance = (0.94 + 0.24 * u + 0.2 * throatBlend) * (0.76 + 0.24 * baseCalm);
      if (isEdge) {
        radiance *= genome.edgeGlowBoost;
      } else if (isMidrib) {
        radiance *= 1.15 + 0.32 * genome.midribStripeStrength;
      } else if (isVein) {
        radiance *= 0.98 + 0.24 * genome.veinProminence;
      }
      if (spotStrength > 0.35) {
        const spotLum = 0.299 * palette.spot.r + 0.587 * palette.spot.g + 0.114 * palette.spot.b;
        radiance *= spotLum > 0.45 ? 1.38 : 1.05;
      }
      radiance *= genome.glowIntensity;

      const pSize =
        (isEdge
          ? rng.range(2.15, 3.45)
          : isMidrib
            ? rng.range(2.05, 3.25)
            : isVein
              ? rng.range(1.85, 2.95)
              : isSpotSample
                ? rng.range(2.3, 3.6)
                : rng.range(1.75, 2.85)) * genome.particleSizeScale;

      const rawAlpha = isEdge
        ? 0.38
        : isMidrib
          ? 0.33
          : isVein
            ? 0.25
            : isSpotSample
              ? 0.42
              : 0.168;
      const pAlpha = rawAlpha * baseCalm;
      const pTwinkle = isEdge ? 0.32 : isMidrib ? 0.24 : isVein ? 0.16 : isSpotSample ? 0.22 : 0.08;

      builder.push(
        tx,
        ty,
        tz,
        bx,
        by,
        bz,
        sx,
        sy,
        sz,
        tmpColor.r * radiance,
        tmpColor.g * radiance,
        tmpColor.b * radiance,
        pSize,
        petalDelayBase + u * 0.15 + rng.range(0, 0.03),
        rng.range(0, Math.PI * 2),
        role,
        u,
        pAlpha,
        pTwinkle,
      );
    }
  }

  // =========================================================================
  // 5. STAMENS, GLOWING T-SHAPED POLLEN ANTHERS & CENTRAL PISTIL
  // =========================================================================
  const stamenCount = genome.petalCount;
  const pistilParticles = 880;
  const perStamenParticles = Math.floor((stamenTotalCount - pistilParticles) / stamenCount);

  for (let si = 0; si < stamenCount; si++) {
    const angle = ((si + 0.5) / stamenCount) * Math.PI * 2 + rng.range(-0.08, 0.08);
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const radDirX = headRight.x * cosA + headForward.x * sinA;
    const radDirY = headRight.y * cosA + headForward.y * sinA;
    const radDirZ = headRight.z * cosA + headForward.z * sinA;

    const latDirX = -headRight.x * sinA + headForward.x * cosA;
    const latDirY = -headRight.y * sinA + headForward.y * cosA;
    const latDirZ = -headRight.z * sinA + headForward.z * cosA;

    const sLen = genome.stamenLength * rng.range(0.92, 1.08);
    const sFlare = genome.stamenFlare * rng.range(0.86, 1.16);
    const filamentCount = Math.floor(perStamenParticles * 0.44);
    const antherCount = perStamenParticles - filamentCount;

    const evalFilament = (u: number, isBud: boolean): [number, number, number] => {
      const flare = isBud ? 0.12 : sFlare;
      // Graceful botanical curve: sweeps out then turns slightly up near anther tip
      const r = 0.06 + sLen * flare * Math.pow(u, 1.25) * (1 - 0.18 * u * u);
      const z = sLen * (isBud ? 0.84 : 1.0) * (u * 0.96 - 0.12 * flare * u * u);
      return [
        crownPos.x + radDirX * r + headUp.x * z,
        crownPos.y + radDirY * r + headUp.y * z,
        crownPos.z + radDirZ * r + headUp.z * z,
      ];
    };

    // Slender luminous filament thread
    for (let fi = 0; fi < filamentCount; fi++) {
      const u = rng.next();
      const [tx0, ty0, tz0] = evalFilament(u, false);
      const [bx0, by0, bz0] = evalFilament(u, true);

      const th = rng.range(0, Math.PI * 2);
      const rad = 0.017 * (1 - 0.35 * u);
      const ox = (latDirX * Math.cos(th) + radDirX * Math.sin(th)) * rad;
      const oy = (latDirY * Math.cos(th) + radDirY * Math.sin(th)) * rad;
      const oz = (latDirZ * Math.cos(th) + radDirZ * Math.sin(th)) * rad;

      const tx = tx0 + ox;
      const ty = ty0 + oy;
      const tz = tz0 + oz;
      const bx = bx0 + ox * 0.7;
      const by = by0 + oy * 0.7;
      const bz = bz0 + oz * 0.7;

      tmpColor.copy(palette.throat).lerp(palette.filament, smoothstep(0.15, 0.85, u));
      const lum = (0.96 + 0.3 * u) * genome.glowIntensity;
      const [sx, sy, sz] = computeStartOrigin(genome, rng, bx, by, bz, 5, stem.yBase);

      builder.push(
        tx,
        ty,
        tz,
        bx,
        by,
        bz,
        sx,
        sy,
        sz,
        tmpColor.r * lum,
        tmpColor.g * lum,
        tmpColor.b * lum,
        rng.range(1.65, 2.6) * genome.particleSizeScale,
        0.44 + u * 0.16,
        rng.range(0, Math.PI * 2),
        5,
        u,
        0.34 * (0.4 + 0.6 * smoothstep(0.0, 0.25, u)),
        0.18,
      );
    }

    // Velvety oblong T-shaped pollen anther capsule
    const [tipTx, tipTy, tipTz] = evalFilament(1.0, false);
    const [tipBx, tipBy, tipBz] = evalFilament(1.0, true);
    const antherHalfLen = 0.16 * genome.antherScale;
    const antherRad = 0.048 * genome.antherScale;
    const tiltAnther = rng.range(-0.35, 0.35);

    // Anther axis lies mostly perpendicular to filament (T-shape!)
    const aAxisX = latDirX * Math.cos(tiltAnther) + headUp.x * Math.sin(tiltAnther);
    const aAxisY = latDirY * Math.cos(tiltAnther) + headUp.y * Math.sin(tiltAnther);
    const aAxisZ = latDirZ * Math.cos(tiltAnther) + headUp.z * Math.sin(tiltAnther);

    const aPerpX = radDirX;
    const aPerpY = radDirY;
    const aPerpZ = radDirZ;

    const aPerp2X = headUp.x * Math.cos(tiltAnther) - latDirX * Math.sin(tiltAnther);
    const aPerp2Y = headUp.y * Math.cos(tiltAnther) - latDirY * Math.sin(tiltAnther);
    const aPerp2Z = headUp.z * Math.cos(tiltAnther) - latDirZ * Math.sin(tiltAnther);

    for (let ai = 0; ai < antherCount; ai++) {
      const isPollenHalo = rng.chance(0.16);
      const along = rng.range(-1, 1);
      const profile = Math.sqrt(Math.max(0.05, 1 - along * along * 0.88));
      const th = rng.range(0, Math.PI * 2);
      const radSpread = isPollenHalo ? rng.range(1.15, 2.45) : Math.sqrt(rng.range(0.25, 1.0));
      const rOff = antherRad * profile * radSpread;
      const lOff = along * antherHalfLen * (isPollenHalo ? rng.range(1.0, 1.45) : 1.0);

      const ox = aAxisX * lOff + (aPerpX * Math.cos(th) + aPerp2X * Math.sin(th)) * rOff;
      const oy = aAxisY * lOff + (aPerpY * Math.cos(th) + aPerp2Y * Math.sin(th)) * rOff;
      const oz = aAxisZ * lOff + (aPerpZ * Math.cos(th) + aPerp2Z * Math.sin(th)) * rOff;

      const tx = tipTx + ox;
      const ty = tipTy + oy;
      const tz = tipTz + oz;
      const bx = tipBx + ox * 0.72;
      const by = tipBy + oy * 0.72;
      const bz = tipBz + oz * 0.72;

      tmpColor.copy(palette.anther);
      if (isPollenHalo) {
        tmpColor.lerp(palette.petalEdge, 0.25);
      }
      // Luminous warm pollen bloom on anthers
      const lum = genome.pollenGlow * (isPollenHalo ? 1.05 : rng.range(0.85, 1.25));
      const [sx, sy, sz] = computeStartOrigin(genome, rng, bx, by, bz, 5, stem.yBase);

      builder.push(
        tx,
        ty,
        tz,
        bx,
        by,
        bz,
        sx,
        sy,
        sz,
        tmpColor.r * lum,
        tmpColor.g * lum,
        tmpColor.b * lum,
        rng.range(isPollenHalo ? 1.9 : 2.2, isPollenHalo ? 3.4 : 3.9) * genome.particleSizeScale,
        0.54 + rng.range(0, 0.1),
        rng.range(0, Math.PI * 2),
        5,
        1.0,
        isPollenHalo ? 0.32 : 0.48,
        isPollenHalo ? 0.55 : 0.36,
      );
    }
  }

  // Central Pistil Style & 3-Lobed Stigma
  const pistilCurveAngle = rng.range(0, Math.PI * 2);
  const pBendDirX = headRight.x * Math.cos(pistilCurveAngle) + headForward.x * Math.sin(pistilCurveAngle);
  const pBendDirY = headRight.y * Math.cos(pistilCurveAngle) + headForward.y * Math.sin(pistilCurveAngle);
  const pBendDirZ = headRight.z * Math.cos(pistilCurveAngle) + headForward.z * Math.sin(pistilCurveAngle);

  const evalPistil = (u: number, isBud: boolean): [number, number, number] => {
    const bend = (isBud ? 0.06 : genome.pistilCurve) * u * u;
    const z = genome.pistilLength * (isBud ? 0.84 : 1.0) * u;
    return [
      crownPos.x + headUp.x * z + pBendDirX * bend,
      crownPos.y + headUp.y * z + pBendDirY * bend,
      crownPos.z + headUp.z * z + pBendDirZ * bend,
    ];
  };

  const styleCount = Math.floor(pistilParticles * 0.56);
  for (let i = 0; i < styleCount; i++) {
    const u = rng.next();
    const [tx0, ty0, tz0] = evalPistil(u, false);
    const [bx0, by0, bz0] = evalPistil(u, true);
    const th = rng.range(0, Math.PI * 2);
    const rad = 0.032 * (1 - 0.25 * u);
    const ox = (headRight.x * Math.cos(th) + headForward.x * Math.sin(th)) * rad;
    const oy = (headRight.y * Math.cos(th) + headForward.y * Math.sin(th)) * rad;
    const oz = (headRight.z * Math.cos(th) + headForward.z * Math.sin(th)) * rad;

    tmpColor.copy(palette.throat).lerp(palette.stigma, u);
    const lum = (0.78 + 0.25 * u) * genome.glowIntensity;
    const [sx, sy, sz] = computeStartOrigin(genome, rng, bx0 + ox, by0 + oy, bz0 + oz, 5, stem.yBase);

    builder.push(
      tx0 + ox,
      ty0 + oy,
      tz0 + oz,
      bx0 + ox,
      by0 + oy,
      bz0 + oz,
      sx,
      sy,
      sz,
      tmpColor.r * lum,
      tmpColor.g * lum,
      tmpColor.b * lum,
      rng.range(1.6, 2.5) * genome.particleSizeScale,
      0.42 + u * 0.16,
      rng.range(0, Math.PI * 2),
      5,
      u,
      0.26 * (0.4 + 0.6 * smoothstep(0.0, 0.25, u)),
      0.18,
    );
  }

  // Trilobed crystalline stigma at tip of pistil
  const [stTx, stTy, stTz] = evalPistil(1.0, false);
  const [stBx, stBy, stBz] = evalPistil(1.0, true);
  const stigmaCount = pistilParticles - styleCount;
  for (let i = 0; i < stigmaCount; i++) {
    const lobe = i % 3;
    const lobeAng = (lobe / 3) * Math.PI * 2;
    const lx = (headRight.x * Math.cos(lobeAng) + headForward.x * Math.sin(lobeAng)) * 0.048;
    const ly = (headRight.y * Math.cos(lobeAng) + headForward.y * Math.sin(lobeAng)) * 0.048;
    const lz = (headRight.z * Math.cos(lobeAng) + headForward.z * Math.sin(lobeAng)) * 0.048;

    const rx = rng.gaussian() * 0.028;
    const ry = rng.gaussian() * 0.028;
    const rz = rng.gaussian() * 0.028;

    const ox = lx + headRight.x * rx + headForward.x * ry + headUp.x * (0.02 + rz);
    const oy = ly + headRight.y * rx + headForward.y * ry + headUp.y * (0.02 + rz);
    const oz = lz + headRight.z * rx + headForward.z * ry + headUp.z * (0.02 + rz);

    tmpColor.copy(palette.stigma).lerp(palette.petalEdge, 0.35);
    const lum = 1.15 * genome.glowIntensity;
    const [sx, sy, sz] = computeStartOrigin(genome, rng, stBx + ox, stBy + oy, stBz + oz, 5, stem.yBase);

    builder.push(
      stTx + ox,
      stTy + oy,
      stTz + oz,
      stBx + ox,
      stBy + oy,
      stBz + oz,
      sx,
      sy,
      sz,
      tmpColor.r * lum,
      tmpColor.g * lum,
      tmpColor.b * lum,
      rng.range(2.0, 3.3) * genome.particleSizeScale,
      0.55 + rng.range(0, 0.08),
      rng.range(0, Math.PI * 2),
      5,
      1.0,
      0.42,
      0.38,
    );
  }

  // =========================================================================
  // COMPUTE STRUCTURAL BOUNDS TO CENTER COMPOSITION PERFECTLY
  // =========================================================================
  const structuralCount = builder.count;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < structuralCount; i++) {
    const i3 = i * 3;
    const x = builder.targetPos[i3];
    const y = builder.targetPos[i3 + 1];
    const z = builder.targetPos[i3 + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const centerX = (minX + maxX) * 0.5;
  const centerY = (minY + maxY) * 0.5;
  const centerZ = (minZ + maxZ) * 0.5;

  // Recenter all structural points around (0, 0, 0) so OrbitControls pivots smoothly around the lily!
  for (let i = 0; i < structuralCount; i++) {
    const i3 = i * 3;
    builder.targetPos[i3] -= centerX;
    builder.targetPos[i3 + 1] -= centerY;
    builder.targetPos[i3 + 2] -= centerZ;

    builder.budPos[i3] -= centerX;
    builder.budPos[i3 + 1] -= centerY;
    builder.budPos[i3 + 2] -= centerZ;

    builder.startPos[i3] -= centerX;
    builder.startPos[i3 + 1] -= centerY;
    builder.startPos[i3 + 2] -= centerZ;
  }

  const shiftedCrownX = crownPos.x - centerX;
  const shiftedCrownY = crownPos.y - centerY;
  const shiftedCrownZ = crownPos.z - centerZ;

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const spanZ = maxZ - minZ;
  const boundingRadius = Math.max(spanX, spanY, spanZ) * 0.52;

  // =========================================================================
  // 6. AMBIENT FLOATING POLLEN & LUMINOUS CONSERVATORY MOTES
  // =========================================================================
  for (let i = 0; i < ambientCount; i++) {
    const nearBloom = rng.chance(0.55);
    let mx: number;
    let my: number;
    let mz: number;

    if (nearBloom) {
      // Drifting golden pollen & radiant aura right around the lily blossom
      const theta = rng.range(0, Math.PI * 2);
      const r = Math.pow(rng.next(), 0.62) * (genome.petalLength * 1.45);
      mx = shiftedCrownX + Math.cos(theta) * r;
      my = shiftedCrownY + rng.range(-1.9, 2.3);
      mz = shiftedCrownZ + Math.sin(theta) * r;
    } else {
      // Ethereal wide depth-field bokeh spores surrounding the whole specimen
      const theta = rng.range(0, Math.PI * 2);
      const r = rng.range(1.2, 6.2);
      mx = Math.cos(theta) * r;
      my = rng.range(-3.6, 3.8);
      mz = Math.sin(theta) * r;
    }

    const tintRoll = rng.next();
    if (tintRoll < 0.42) {
      tmpColor.copy(palette.anther);
    } else if (tintRoll < 0.78) {
      tmpColor.copy(palette.aura).lerp(palette.petalEdge, 0.4);
    } else {
      tmpColor.copy(palette.leafTip);
    }

    const lum = (nearBloom ? rng.range(0.9, 1.38) : rng.range(0.5, 0.92)) * genome.glowIntensity;

    builder.push(
      mx,
      my,
      mz,
      mx,
      my,
      mz,
      mx * 1.25,
      my - 1.2,
      mz * 1.25,
      tmpColor.r * lum,
      tmpColor.g * lum,
      tmpColor.b * lum,
      (nearBloom ? rng.range(1.8, 3.7) : rng.range(1.5, 3.9)) * genome.particleSizeScale,
      rng.range(0.05, 0.72),
      rng.range(0, Math.PI * 2),
      6,
      rng.next(),
      nearBloom ? rng.range(0.28, 0.52) : rng.range(0.14, 0.3),
      rng.range(0.42, 0.74),
    );
  }

  // Trim typed arrays to exact count and assemble BufferGeometry
  const finalCount = builder.count;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(builder.targetPos.subarray(0, finalCount * 3), 3));
  geometry.setAttribute('aBudPos', new THREE.BufferAttribute(builder.budPos.subarray(0, finalCount * 3), 3));
  geometry.setAttribute('aStartPos', new THREE.BufferAttribute(builder.startPos.subarray(0, finalCount * 3), 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(builder.colors.subarray(0, finalCount * 3), 3));
  geometry.setAttribute('aMeta', new THREE.BufferAttribute(builder.meta.subarray(0, finalCount * 4), 4));
  geometry.setAttribute(
    'aBloomTiming',
    new THREE.BufferAttribute(builder.bloomTiming.subarray(0, finalCount * 3), 3),
  );

  geometry.computeBoundingSphere();

  return {
    geometry,
    particleCount: finalCount,
    boundingRadius,
    visualCenterY: shiftedCrownY * 0.2,
  };
}

function budTipPos(
  origin: number,
  radDir: number,
  axisDir: number,
  latDir: number,
  r: number,
  z: number,
  lat: number,
): number {
  return origin + radDir * r + axisDir * z + latDir * lat;
}
