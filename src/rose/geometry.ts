/**
 * Procedural 3D Rose Geometry Generator
 * Sculptural hybrid-tea 3D rose composed of:
 *  - Multi-layered golden-angle spiral petals forming a lush, tall goblet silhouette:
 *      inner curled bud crown -> cupped overlapping mid petals -> gracefully recurved outer petals
 *  - Plump green receptacle bulb with 5 tightly hugging, gently tipped calyx sepals
 *  - Slightly S-curved tapered stem with 3 crisp curved thorns
 *  - Two balanced, densely sampled arched serrated leaves (mid-right & lower-left) with petioles
 * Generates dual bud/bloom poses for smooth zero-allocation real-time unfurling.
 */

export const MATERIAL_PETAL = 0;
export const MATERIAL_STEM = 1;
export const MATERIAL_LEAF = 2;
export const MATERIAL_SEPAL = 3;
export const MATERIAL_THORN = 4;

export interface RoseGeometry {
  count: number;
  /** Closed bud positions (bloom = 0) */
  closedPos: Float32Array;
  /** Fully open positions (bloom = 1) */
  openPos: Float32Array;
  /** Closed bud normals */
  closedNorm: Float32Array;
  /** Fully open normals */
  openNorm: Float32Array;
  /** Material ID per point */
  material: Uint8Array;
  /** Ordered reveal threshold in [0.0 .. 1.66] */
  reveal: Float32Array;
  /** Ambient occlusion in [0.35 .. 1.0] */
  ao: Float32Array;
  /** Extra rim highlight emphasis for petal margins / leaf midribs [0 .. 1] */
  rimWeight: Float32Array;
  /** Vertical bounds for framing & frontier tracking */
  minY: number;
  maxY: number;
}

const GOLDEN_ANGLE = 2.399963229728653; // pi * (3 - sqrt(5)) ≈ 137.508°

// Rose vertical layout constants
const STEM_Y_BOTTOM = -1.62;
const STEM_Y_TOP = 0.14;
// Gentle ~13° tilt toward the viewer: showcases the spiral inner heart while keeping a proud goblet silhouette
const HEAD_TILT_X = 0.22;
const HEAD_TILT_Z = -0.05;

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function normalize(x: number, y: number, z: number): Vec3 {
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function stemCenter(s: number): Vec3 {
  const y = STEM_Y_BOTTOM + s * (STEM_Y_TOP - STEM_Y_BOTTOM);
  // Subtle graceful S-curve
  const x = 0.082 * Math.sin(s * Math.PI * 1.42 - 0.35);
  const z = 0.036 * Math.sin(s * Math.PI * 1.12);
  return { x, y, z };
}

function stemTangent(s: number): Vec3 {
  const eps = 0.002;
  const a = stemCenter(Math.max(0, s - eps));
  const b = stemCenter(Math.min(1, s + eps));
  return normalize(b.x - a.x, b.y - a.y, b.z - a.z);
}

function rotateHeadLocal(p: Vec3, origin: Vec3): Vec3 {
  const cz = Math.cos(HEAD_TILT_Z);
  const sz = Math.sin(HEAD_TILT_Z);
  const x1 = p.x * cz - p.y * sz;
  const y1 = p.x * sz + p.y * cz;
  const z1 = p.z;

  const cx = Math.cos(HEAD_TILT_X);
  const sx = Math.sin(HEAD_TILT_X);
  const y2 = y1 * cx - z1 * sx;
  const z2 = y1 * sx + z1 * cx;

  return {
    x: origin.x + x1,
    y: origin.y + y2,
    z: origin.z + z2,
  };
}

function rotateHeadNormal(n: Vec3): Vec3 {
  const cz = Math.cos(HEAD_TILT_Z);
  const sz = Math.sin(HEAD_TILT_Z);
  const x1 = n.x * cz - n.y * sz;
  const y1 = n.x * sz + n.y * cz;
  const z1 = n.z;

  const cx = Math.cos(HEAD_TILT_X);
  const sx = Math.sin(HEAD_TILT_X);
  const y2 = y1 * cx - z1 * sx;
  const z2 = y1 * sx + z1 * cx;

  return normalize(x1, y2, z2);
}

/**
 * Evaluates a single parametric rose petal point in rose-head local coordinates.
 * Designed for a classic, unmistakably rose-shaped hybrid-tea goblet silhouette:
 *  - Rounded plump lower cup belly rising almost vertically through the mid-bowl
 *  - Tall, tightly coiled inner spiral bud crowning the center
 *  - Broad, gracefully recurved upper lips on mid and outer petals with subtle edge ripples
 *
 * k: petal index [0..N-1], t: normalized layer [0..1] (0 = inner bud, 1 = outer guard petal)
 * u: width [-1..1], v: base-to-tip [0..1], bloom: [0..1]
 */
function evalPetalLocal(
  k: number,
  t: number,
  u: number,
  v: number,
  bloom: number
): Vec3 {
  const theta = k * GOLDEN_ANGLE + 0.52;
  // Unfurling factor: closed bud stays compact (0.28), full bloom opens lushly (1.0)
  const open = 0.28 + 0.72 * bloom;
  const vClamped = Math.max(0.001, Math.min(0.999, v));

  // Layer radial anchor at receptacle
  const rBase = 0.016 + 0.092 * Math.pow(t, 1.15);

  // Classic rose crown height curve:
  // Inner bud & mid petals rise proudest (~0.84-0.88), outer guard petals sit slightly lower (~0.74)
  // so every inner layer is clearly visible over the outer rim!
  const midBell = Math.sin(Math.pow(t, 0.78) * Math.PI);
  const petalHeight = 0.72 + 0.16 * midBell - 0.09 * Math.pow(t, 2.2);

  // Rounded goblet belly profile: swells smoothly near the base (like a chalice),
  // then rises gracefully upright before curling at the upper lip
  const bellyCurve = Math.pow(Math.sin(vClamped * Math.PI * 0.58), 0.72);

  // Target cup radius per layer (keeps total diameter ~1.12 vs height ~0.92 -> iconic goblet!)
  const maxLayerR = (0.075 + 0.365 * Math.pow(t, 1.05)) * (0.56 + 0.44 * open);
  const cupR = rBase + maxLayerR * bellyCurve;

  // Inner bud curls gently inward at the top; mid/outer petals roll outward gracefully at upper lip
  const tipT = Math.max(0, (v - 0.56) / 0.44);
  const innerTuck = -0.055 * (1 - t) * (1 - t) * Math.pow(v, 1.6);
  const outerLipCurl =
    Math.pow(Math.max(0, t - 0.14) / 0.86, 1.05) *
    0.175 *
    open *
    tipT *
    tipT *
    (0.62 + 0.38 * Math.cos(u * Math.PI * 0.55));

  // Transverse petal cupping (soft convex pillow across petal width)
  const transverseCup =
    (0.025 + 0.042 * t) * (1 - u * u) * Math.sin(vClamped * Math.PI);

  // Subtle organic ruffled edge wave near the petal lip
  const ripple =
    (0.008 + 0.020 * t) *
    Math.sin(u * 4.2 + k * 2.3) *
    Math.pow(v, 2.0) *
    (0.45 + 0.55 * open);

  // Gentle spiral offset so adjacent overlapping petals separate cleanly in Z-buffer
  const spiralStep = 0.014 * (1 - t * 0.6) * (u + 1) * 0.5;

  const R = Math.max(
    0.006,
    cupR + transverseCup + innerTuck + outerLipCurl + ripple + spiralStep
  );

  // Subtle rose-petal central arch at u = 0 along the top lip (smooth rounded peak, no spiky isolated tips)
  const lipArch =
    (0.018 + 0.016 * t) * Math.exp(-u * u * 2.4) * Math.pow(v, 1.8);

  // Vertical elevation: tall arched rise with graceful lip roll-over on outermost petals
  const lipRollDrop = -outerLipCurl * 0.46 * tipT;
  const baseLift = 0.06 * (1 - t); // inner bud core sits slightly elevated in the goblet
  const Y =
    baseLift +
    petalHeight * Math.pow(vClamped, 0.84) +
    lipArch +
    lipRollDrop;

  // Obovate petal angular width envelope: narrow base, broad rounded upper shoulders
  const widthEnv = Math.pow(
    Math.max(0, Math.sin(Math.pow(vClamped, 1.05) * Math.PI)),
    0.62
  );
  // Inner petals wrap tightly around center; outer petals span wide broad arcs
  const halfAngle = (1.38 - 0.46 * t) * (0.82 + 0.18 * open);

  // Iconic tight rose spiral twist in the inner heart
  const spiralTwist = (1 - t) * (1 - t) * 0.72 * v;
  const phi = theta + u * halfAngle * widthEnv + spiralTwist;

  return {
    x: R * Math.cos(phi),
    y: Y,
    z: R * Math.sin(phi),
  };
}

function evalPetalNormal(
  k: number,
  t: number,
  u: number,
  v: number,
  bloom: number
): Vec3 {
  const du = 0.014;
  const dv = 0.014;
  const u0 = Math.max(-1, u - du);
  const u1 = Math.min(1, u + du);
  const v0 = Math.max(0.002, v - dv);
  const v1 = Math.min(0.998, v + dv);

  const pu0 = evalPetalLocal(k, t, u0, v, bloom);
  const pu1 = evalPetalLocal(k, t, u1, v, bloom);
  const pv0 = evalPetalLocal(k, t, u, v0, bloom);
  const pv1 = evalPetalLocal(k, t, u, v1, bloom);

  const dU = { x: pu1.x - pu0.x, y: pu1.y - pu0.y, z: pu1.z - pu0.z };
  const dV = { x: pv1.x - pv0.x, y: pv1.y - pv0.y, z: pv1.z - pv0.z };
  const n = cross(dV, dU);
  return normalize(n.x, n.y, n.z);
}

/**
 * Botanical serrated rose leaf specification & evaluator.
 */
interface LeafSpec {
  stemS: number;
  side: 1 | -1; // +1 right, -1 left
  length: number;
  halfWidth: number;
  yaw: number;
  pitchRise: number;
  archDrop: number;
  tiltToCamera: number; // tilts leaf blade nicely toward viewer so both leaves catch light cleanly
  revealBase: number;
  revealSpan: number;
}

function evalLeafPoint(spec: LeafSpec, u: number, v: number): Vec3 {
  const attach = stemCenter(spec.stemS);
  const vc = Math.max(0.001, Math.min(0.999, v));

  // Classic pointed ovate rose leaf with clean botanical serrations along margins
  // Smoothly swells from petiole then tapers gracefully to a crisp pointed tip
  const baseProfile = Math.sin(Math.pow(vc, 0.72) * Math.PI) * Math.pow(1 - vc * 0.28, 0.65);
  const serration =
    v > 0.14 && v < 0.86
      ? 0.068 *
        Math.pow(0.5 + 0.5 * Math.sin(v * Math.PI * 12), 1.6) *
        Math.sin(vc * Math.PI)
      : 0;
  const halfW = spec.halfWidth * (Math.pow(Math.max(0, baseProfile), 0.88) + serration);

  const along = v * spec.length;
  const across = u * halfW;

  // Gentle organic arch: rises smoothly from petiole, arches gracefully to a pointed tip
  const archY =
    Math.sin(vc * Math.PI * 0.76) * spec.pitchRise * spec.length -
    Math.pow(vc, 2.2) * spec.archDrop;

  // V-fold along central midrib + subtle lateral vein ripple
  const midribV = Math.abs(u) * 0.036 * Math.sin(vc * Math.PI);
  const veinWave =
    0.006 * Math.sin((v * 10 - Math.abs(u) * 3.0) * Math.PI) * Math.sin(vc * Math.PI);

  const localX = spec.side * along;
  const localY0 = archY + midribV + veinWave;
  const localZ0 = across;

  // Tilt leaf face gently toward viewer (+Z) around X-axis so both left & right leaves
  // display their lush upper surfaces and midribs cleanly
  const ct = Math.cos(spec.tiltToCamera);
  const st = Math.sin(spec.tiltToCamera);
  const ry = localY0 * ct - localZ0 * st;
  const rz = localY0 * st + localZ0 * ct;

  // Yaw around Y so leaves extend forward-outward in balanced 3D space
  const cy = Math.cos(spec.yaw);
  const sy = Math.sin(spec.yaw);
  const wx = localX * cy - rz * sy;
  const wz = localX * sy + rz * cy;

  // Short petiole offset from stem centerline
  const petioleLen = 0.078;
  const petioleX = spec.side * petioleLen * cy;
  const petioleY = 0.032;
  const petioleZ = 0.018 + spec.side * petioleLen * sy;

  return {
    x: attach.x + petioleX + wx,
    y: attach.y + petioleY + ry,
    z: attach.z + petioleZ + wz,
  };
}

function evalLeafNormal(spec: LeafSpec, u: number, v: number): Vec3 {
  const du = 0.018;
  const dv = 0.018;
  const u0 = Math.max(-1, u - du);
  const u1 = Math.min(1, u + du);
  const v0 = Math.max(0.005, v - dv);
  const v1 = Math.min(0.995, v + dv);

  const pu0 = evalLeafPoint(spec, u0, v);
  const pu1 = evalLeafPoint(spec, u1, v);
  const pv0 = evalLeafPoint(spec, u, v0);
  const pv1 = evalLeafPoint(spec, u, v1);

  const dU = { x: pu1.x - pu0.x, y: pu1.y - pu0.y, z: pu1.z - pu0.z };
  const dV = { x: pv1.x - pv0.x, y: pv1.y - pv0.y, z: pv1.z - pv0.z };
  const n = spec.side > 0 ? cross(dU, dV) : cross(dV, dU);
  // Ensure upper face normal points generally upward/toward viewer
  const norm = normalize(n.x, n.y, n.z);
  return norm.y < 0 ? { x: -norm.x, y: -norm.y, z: -norm.z } : norm;
}

/**
 * Generates the complete 3D procedural rose point cloud.
 */
export function buildRoseGeometry(): RoseGeometry {
  const cPos: number[] = [];
  const oPos: number[] = [];
  const cNorm: number[] = [];
  const oNorm: number[] = [];
  const mat: number[] = [];
  const rev: number[] = [];
  const aoArr: number[] = [];
  const rimArr: number[] = [];

  let minY = Infinity;
  let maxY = -Infinity;

  const pushPoint = (
    cp: Vec3,
    op: Vec3,
    cn: Vec3,
    on: Vec3,
    materialId: number,
    revealVal: number,
    aoVal: number,
    rimVal: number
  ) => {
    cPos.push(cp.x, cp.y, cp.z);
    oPos.push(op.x, op.y, op.z);
    cNorm.push(cn.x, cn.y, cn.z);
    oNorm.push(on.x, on.y, on.z);
    mat.push(materialId);
    rev.push(revealVal);
    aoArr.push(aoVal);
    rimArr.push(rimVal);
    if (op.y < minY) minY = op.y;
    if (op.y > maxY) maxY = op.y;
  };

  // =========================================================================
  // 1. STEM (S-curved tapered cylinder + plump calyx receptacle bulb at top)
  // =========================================================================
  const STEM_STEPS = 112;
  const STEM_RADIAL = 20;

  for (let i = 0; i <= STEM_STEPS; i++) {
    const s = i / STEM_STEPS;
    const center = stemCenter(s);
    const tang = stemTangent(s);

    const ref: Vec3 = { x: 0, y: 0, z: 1 };
    const cr = cross(tang, ref);
    const right = normalize(cr.x, cr.y, cr.z);
    const fwd = cross(right, tang);

    // Sleek tapered stem swelling smoothly into the green rose-hip receptacle at s > 0.87
    const baseRadius = 0.028 + 0.011 * s;
    const receptacle =
      s > 0.87
        ? 0.068 * Math.sin(((s - 0.87) / 0.13) * Math.PI * 0.78)
        : 0;
    const radius = baseRadius + receptacle;

    // Reveal sweeps cleanly from base (0.00) up to receptacle (0.76)
    const revealVal = s * 0.76;

    for (let j = 0; j < STEM_RADIAL; j++) {
      const a = (j / STEM_RADIAL) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);

      const nx = right.x * ca + fwd.x * sa;
      const ny = right.y * ca + fwd.y * sa;
      const nz = right.z * ca + fwd.z * sa;

      const p: Vec3 = {
        x: center.x + nx * radius,
        y: center.y + ny * radius,
        z: center.z + nz * radius,
      };
      const n = normalize(nx, ny, nz);

      pushPoint(p, p, n, n, MATERIAL_STEM, revealVal, 0.74 + 0.24 * s, 0.14);
    }
  }

  // =========================================================================
  // 2. THORNS (3 crisp angled, slightly hooked thorns along the stem)
  // =========================================================================
  const thornSpecs = [
    { s: 0.24, angle: 0.18, len: 0.125, baseR: 0.025 },
    { s: 0.52, angle: Math.PI - 0.24, len: 0.13, baseR: 0.025 },
    { s: 0.77, angle: -0.22, len: 0.115, baseR: 0.023 },
  ];

  for (const th of thornSpecs) {
    const base = stemCenter(th.s);
    const dirX = Math.cos(th.angle);
    const dirZ = Math.sin(th.angle);
    const revBase = th.s * 0.76;

    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      const r = th.baseR * Math.pow(1 - t, 1.3);
      const out = 0.028 + t * th.len;
      const droopY = -0.044 * t * t;
      const cx = base.x + dirX * out;
      const cy = base.y + droopY;
      const cz = base.z + dirZ * out;

      const rings = t > 0.85 ? 5 : 9;
      for (let j = 0; j < rings; j++) {
        const a = (j / rings) * Math.PI * 2;
        const perpX = -dirZ;
        const perpZ = dirX;
        const nx = perpX * Math.cos(a) + dirX * 0.35;
        const ny = Math.sin(a) - 0.2;
        const nz = perpZ * Math.cos(a) + dirZ * 0.35;
        const n = normalize(nx, ny, nz);
        const p: Vec3 = {
          x: cx + perpX * Math.cos(a) * r,
          y: cy + Math.sin(a) * r,
          z: cz + perpZ * Math.cos(a) * r,
        };
        pushPoint(p, p, n, n, MATERIAL_THORN, revBase + t * 0.05, 0.82, 0.35);
      }
    }
  }

  // =========================================================================
  // 3. TWO BALANCED SERRATED LEAVES (Mid-Right & Lower-Left)
  // =========================================================================
  const leaves: LeafSpec[] = [
    // Mid-right leaf: graceful pointed upward-outward arch
    {
      stemS: 0.60,
      side: 1,
      length: 0.82,
      halfWidth: 0.195,
      yaw: -0.18,
      pitchRise: 0.42,
      archDrop: 0.11,
      tiltToCamera: 0.58,
      revealBase: 0.44,
      revealSpan: 0.36,
    },
    // Lower-left leaf: counter-balanced slightly larger lower leaf
    {
      stemS: 0.37,
      side: -1,
      length: 0.86,
      halfWidth: 0.205,
      yaw: 0.20,
      pitchRise: 0.35,
      archDrop: 0.13,
      tiltToCamera: 0.60,
      revealBase: 0.27,
      revealSpan: 0.36,
    },
  ];

  const LEAF_U = 26;
  const LEAF_V = 44;

  for (const leaf of leaves) {
    // Clean continuous petiole stalk from stem into leaf blade
    const attach = stemCenter(leaf.stemS);
    const leafBase = evalLeafPoint(leaf, 0, 0.03);
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const px = attach.x + (leafBase.x - attach.x) * t;
      const py = attach.y + (leafBase.y - attach.y) * t;
      const pz = attach.z + (leafBase.z - attach.z) * t;
      for (let j = 0; j < 8; j++) {
        const a = (j / 8) * Math.PI * 2;
        const r = 0.019 * (1 - 0.22 * t);
        const n = normalize(Math.cos(a) * 0.3, Math.sin(a), Math.cos(a));
        const p: Vec3 = { x: px + n.x * r, y: py + n.y * r, z: pz + n.z * r };
        pushPoint(p, p, n, n, MATERIAL_STEM, leaf.revealBase + t * 0.04, 0.8, 0.15);
      }
    }

    // Densely sampled serrated leaf blade (zero gaps at margins or tip)
    for (let iv = 1; iv <= LEAF_V; iv++) {
      const v = iv / LEAF_V;
      for (let iu = 0; iu <= LEAF_U; iu++) {
        const u = (iu / LEAF_U) * 2 - 1;
        const p = evalLeafPoint(leaf, u, v);
        const n = evalLeafNormal(leaf, u, v);

        const edgeDist = Math.abs(u);
        const isMidrib = edgeDist < 0.10 ? 0.32 : 0;
        const rimBoost = edgeDist > 0.82 ? 0.52 : isMidrib;
        const ao = 0.74 + 0.24 * Math.sin(v * Math.PI * 0.85);
        const revVal =
          leaf.revealBase + 0.03 + v * leaf.revealSpan + edgeDist * 0.03;

        pushPoint(p, p, n, n, MATERIAL_LEAF, revVal, Math.min(1, ao), rimBoost);
      }
    }
  }

  // =========================================================================
  // 4. CALYX / 5 CURVED GREEN SEPALS HUGGING THE LOWER GOBLET
  // =========================================================================
  const headOrigin = stemCenter(1.0);
  const SEPAL_COUNT = 5;

  for (let sIdx = 0; sIdx < SEPAL_COUNT; sIdx++) {
    const phi0 = (sIdx / SEPAL_COUNT) * Math.PI * 2 + 0.32;
    for (let iv = 0; iv <= 16; iv++) {
      const v = iv / 16;
      for (let iu = 0; iu <= 9; iu++) {
        const u = (iu / 9) * 2 - 1;
        // Broad calyx base tapering to delicate pointed sepal tip
        const widthEnv = Math.sin(Math.pow(Math.max(0.01, v), 0.65) * Math.PI);
        const halfAng = 0.44 * widthEnv * (1 - 0.35 * v);

        const evalSepal = (bloom: number): Vec3 => {
          const open = 0.25 + 0.75 * bloom;
          // Hugs the receptacle & lower red cup tightly, then gently tips outward
          const r = 0.072 + 0.22 * Math.sin(v * Math.PI * 0.62) + 0.095 * v * v * open;
          const y = -0.02 + 0.22 * v * (1 - 0.32 * open) - 0.11 * v * v * v * open;
          const phi = phi0 + u * halfAng;
          return rotateHeadLocal(
            { x: r * Math.cos(phi), y, z: r * Math.sin(phi) },
            headOrigin
          );
        };

        const cp = evalSepal(0);
        const op = evalSepal(1);
        const outDir = normalize(Math.cos(phi0), 0.15 - 0.35 * v, Math.sin(phi0));
        const cn = rotateHeadNormal(outDir);
        const revVal = 0.75 + v * 0.14;

        pushPoint(cp, op, cn, cn, MATERIAL_SEPAL, revVal, 0.72 + 0.22 * v, 0.25);
      }
    }
  }

  // =========================================================================
  // 5. MULTI-LAYERED GOLDEN-ANGLE ROSE HEAD PETALS (30 Lush Petals)
  // =========================================================================
  const NUM_PETALS = 30;
  const PETAL_U = 26;
  const PETAL_V = 26;

  for (let k = 0; k < NUM_PETALS; k++) {
    const t = k / (NUM_PETALS - 1); // 0 = innermost curled bud, 1 = outermost guard petal

    for (let iv = 1; iv <= PETAL_V; iv++) {
      const v = iv / PETAL_V;
      for (let iu = 0; iu <= PETAL_U; iu++) {
        const u = (iu / PETAL_U) * 2 - 1;

        const localClosed = evalPetalLocal(k, t, u, v, 0);
        const localOpen = evalPetalLocal(k, t, u, v, 1);

        const normClosedLocal = evalPetalNormal(k, t, u, v, 0);
        const normOpenLocal = evalPetalNormal(k, t, u, v, 1);

        const cp = rotateHeadLocal(localClosed, headOrigin);
        const op = rotateHeadLocal(localOpen, headOrigin);
        const cn = rotateHeadNormal(normClosedLocal);
        const on = rotateHeadNormal(normOpenLocal);

        // Rich volumetric ambient occlusion:
        // Inner petal valleys stay deep velvety burgundy (#4a0812),
        // outer belly glows rich ruby (#c81d32), and curled petal rims sparkle rose-pink (#ff6b81)!
        const depthAO = 0.42 + 0.36 * Math.pow(v, 0.72) + 0.24 * t;
        const isUpperRim = v > 0.76 ? (v - 0.76) / 0.24 : 0;
        const isSideEdge = Math.abs(u) > 0.85 ? ((Math.abs(u) - 0.85) / 0.15) * v * 0.55 : 0;
        const edgeBoost = Math.min(1, isUpperRim * (0.72 + 0.28 * (1 - Math.abs(u) * 0.45)) + isSideEdge);

        // Progressive upward reveal from calyx/outer cup base (0.85) up through inner bud crown (1.66)
        const layerOrder = (1 - t) * 0.28;
        const heightOrder = v * 0.53;
        const revealVal = Math.min(1.66, 0.85 + heightOrder + layerOrder);

        pushPoint(
          cp,
          op,
          cn,
          on,
          MATERIAL_PETAL,
          revealVal,
          Math.min(1.0, depthAO),
          edgeBoost
        );
      }
    }
  }

  const count = mat.length;
  return {
    count,
    closedPos: new Float32Array(cPos),
    openPos: new Float32Array(oPos),
    closedNorm: new Float32Array(cNorm),
    openNorm: new Float32Array(oNorm),
    material: new Uint8Array(mat),
    reveal: new Float32Array(rev),
    ao: new Float32Array(aoArr),
    rimWeight: new Float32Array(rimArr),
    minY,
    maxY,
  };
}
