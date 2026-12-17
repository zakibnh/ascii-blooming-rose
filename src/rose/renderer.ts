/**
 * Real-Time 3D Z-Buffered ASCII Rose Canvas Renderer
 * - Renders onto a high-DPI HTML5 <canvas> using measured monospace metrics
 * - Mathematically compensates for monospace character aspect ratio (~1:2)
 * - Features front-upper key light, continuously orbiting rim light, and ambient fill
 * - Smoothstep progressive reveal wave (t = 0.3s .. 5.4s) with frontier spark emission
 * - Interactive drag-to-orbit + subtle hover parallax with spring return to idle breeze sway
 * - High-performance glyph pass (zero per-glyph shadowBlur overhead) for smooth 60 FPS
 */

import {
  buildRoseGeometry,
  MATERIAL_LEAF,
  MATERIAL_PETAL,
  MATERIAL_SEPAL,
  MATERIAL_THORN,
  type RoseGeometry,
} from './geometry.ts';
import { AtmosphereSystem } from './effects.ts';
import { DEFAULT_CONFIG } from '../config.ts';

// Luminance-ordered ASCII ramp (15 glyphs)
const ASCII_RAMP = '.:-~=+*/\\o08#$@';

export interface FrameTelemetry {
  elapsedSec: number;
  bloomPct: number;
  swayDeg: number;
  renderedLetters: number;
  revealProgress: number;
  frontierVal: number;
  rimLight: [number, number, number];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function easeOutCubic(x: number): number {
  const t = clamp(x, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Maps luminance [0..1] to petal RGB:
 * Shadow #4a0812 (74, 8, 18) -> Mid #c81d32 (200, 29, 50) -> Highlight #ff6b81 (255, 107, 129)
 */
function samplePetalColor(lum: number, glow: number): [number, number, number] {
  let r: number;
  let g: number;
  let b: number;
  if (lum < 0.54) {
    const t = lum / 0.54;
    r = lerp(74, 200, t);
    g = lerp(8, 29, t);
    b = lerp(18, 50, t);
  } else {
    const t = (lum - 0.54) / 0.46;
    r = lerp(200, 255, t);
    g = lerp(29, 107, t);
    b = lerp(50, 129, t);
  }

  // Blend warm rose-white flash along active reveal frontier or specular rim crest
  if (glow > 0.01) {
    const gt = Math.min(1, glow);
    r = lerp(r, 255, gt * 0.72);
    g = lerp(g, 224, gt * 0.68);
    b = lerp(b, 232, gt * 0.64);
  }

  return [r | 0, g | 0, b | 0];
}

/**
 * Maps luminance [0..1] to stem/leaf RGB:
 * Shadow #0d3b1e (13, 59, 30) -> Mid #2ecc71 (46, 204, 113) -> Highlight #88f7b0 (136, 247, 176)
 */
function sampleFoliageColor(
  lum: number,
  glow: number,
  isThorn: boolean
): [number, number, number] {
  let r: number;
  let g: number;
  let b: number;
  if (lum < 0.56) {
    const t = lum / 0.56;
    r = lerp(13, 46, t);
    g = lerp(59, 204, t);
    b = lerp(30, 113, t);
  } else {
    const t = (lum - 0.56) / 0.44;
    r = lerp(46, 136, t);
    g = lerp(204, 247, t);
    b = lerp(113, 176, t);
  }

  if (isThorn) {
    // Subtle woody rose-bronze tint on thorns
    r = lerp(r, 172, 0.36);
    g = lerp(g, 96, 0.28);
    b = lerp(b, 78, 0.26);
  }

  if (glow > 0.01) {
    const gt = Math.min(1, glow);
    r = lerp(r, 255, gt * 0.65);
    g = lerp(g, 246, gt * 0.70);
    b = lerp(b, 222, gt * 0.62);
  }

  return [r | 0, g | 0, b | 0];
}

export class RoseAsciiRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private geometry: RoseGeometry;
  private atmosphere: AtmosphereSystem;

  // Viewport & ASCII grid metrics
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;
  private fontSize = 9;
  private charW = 5.4;
  private charH = 10.2;
  private cols = 0;
  private rows = 0;

  // Flat pre-allocated Z-buffer & cell buffers
  private zBuf = new Float32Array(0);
  private charIdxBuf = new Int16Array(0);
  private colorR = new Uint8Array(0);
  private colorG = new Uint8Array(0);
  private colorB = new Uint8Array(0);
  private alphaBuf = new Float32Array(0);
  private glowBuf = new Float32Array(0);

  // Interactive orbit + parallax state
  private isDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private userYaw = 0;
  private userPitch = 0;
  private targetUserYaw = 0;
  private targetUserPitch = 0;
  private hoverParallaxX = 0;
  private hoverParallaxY = 0;
  private targetHoverX = 0;
  private targetHoverY = 0;
  private hasInteracted = false;
  private onFirstInteract?: () => void;

  // Timeline
  private elapsedSec = 0;

  constructor(canvas: HTMLCanvasElement, onFirstInteract?: () => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;
    this.geometry = buildRoseGeometry();
    this.atmosphere = new AtmosphereSystem();
    this.onFirstInteract = onFirstInteract;

    this.resize();
    this.bindPointerEvents();
  }

  public replay(): void {
    this.elapsedSec = 0;
    this.atmosphere.clearSparks();
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.cssW = Math.max(320, rect.width || window.innerWidth);
    this.cssH = Math.max(420, rect.height || window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(this.cssW * this.dpr);
    this.canvas.height = Math.round(this.cssH * this.dpr);

    // Responsive monospace font sizing targeting ~1,100–1,600 sculpted glyphs
    // across both 9:16 mobile portrait and 16:9 widescreen desktop
    const minDim = Math.min(this.cssW, this.cssH);
    const isPortrait = this.cssH > this.cssW * 1.15;
    if (isPortrait) {
      this.fontSize = clamp(Math.round(this.cssW / 54), 7, 10);
    } else {
      this.fontSize = clamp(Math.round(minDim / 88), 8, 11);
    }

    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.applyFont();

    // Measure actual glyph advance width for exact monospace aspect compensation
    const metrics = this.ctx.measureText('M');
    this.charW = Math.max(4.0, metrics.width || this.fontSize * 0.6);
    this.charH = this.fontSize * 1.12;

    this.cols = Math.ceil(this.cssW / this.charW);
    this.rows = Math.ceil(this.cssH / this.charH);

    const cellCount = this.cols * this.rows;
    if (cellCount !== this.zBuf.length) {
      this.zBuf = new Float32Array(cellCount);
      this.charIdxBuf = new Int16Array(cellCount);
      this.colorR = new Uint8Array(cellCount);
      this.colorG = new Uint8Array(cellCount);
      this.colorB = new Uint8Array(cellCount);
      this.alphaBuf = new Float32Array(cellCount);
      this.glowBuf = new Float32Array(cellCount);
    }
  }

  private applyFont(): void {
    this.ctx.font = `500 ${this.fontSize}px "JetBrains Mono", "Fira Code", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
    this.ctx.textBaseline = 'top';
    this.ctx.textAlign = 'left';
  }

  private bindPointerEvents(): void {
    const el = this.canvas;

    el.addEventListener('pointerdown', (e) => {
      this.isDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      el.setPointerCapture(e.pointerId);
      el.classList.add('grabbing');
      if (!this.hasInteracted) {
        this.hasInteracted = true;
        this.onFirstInteract?.();
      }
    });

    el.addEventListener('pointermove', (e) => {
      if (this.isDragging) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;

        this.targetUserYaw += dx * 0.0085;
        this.targetUserPitch = clamp(
          this.targetUserPitch + dy * 0.0055,
          -0.58,
          0.62
        );
      } else {
        const nx = (e.clientX / this.cssW) * 2 - 1;
        const ny = (e.clientY / this.cssH) * 2 - 1;
        this.targetHoverX = nx * 0.14;
        this.targetHoverY = ny * 0.08;
      }
    });

    const endDrag = () => {
      if (!this.isDragging) return;
      this.isDragging = false;
      el.classList.remove('grabbing');
      this.targetUserYaw = 0;
      this.targetUserPitch = 0;
    };

    el.addEventListener('pointerup', endDrag);
    el.addEventListener('pointercancel', endDrag);
    el.addEventListener('pointerleave', () => {
      if (!this.isDragging) {
        this.targetHoverX = 0;
        this.targetHoverY = 0;
      }
    });
  }

  public stepAndRender(dtRaw: number): FrameTelemetry {
    const dt = Math.min(dtRaw, 0.05);
    this.elapsedSec += dt;
    const t = this.elapsedSec;

    // Smooth spring for interactive orbit + hover parallax
    const springRate = this.isDragging ? 14 : 2.6;
    const lerpAlpha = 1 - Math.exp(-springRate * dt);
    this.userYaw = lerp(this.userYaw, this.targetUserYaw, lerpAlpha);
    this.userPitch = lerp(this.userPitch, this.targetUserPitch, lerpAlpha);

    const hoverAlpha = 1 - Math.exp(-4.5 * dt);
    this.hoverParallaxX = lerp(this.hoverParallaxX, this.targetHoverX, hoverAlpha);
    this.hoverParallaxY = lerp(this.hoverParallaxY, this.targetHoverY, hoverAlpha);

    // =========================================================================
    // 1. ANIMATION PARAMETERS (Reveal, Bloom, Idle 3D Breeze Sway)
    // =========================================================================
    const revStart = DEFAULT_CONFIG.revealStartSec;
    const revEnd = DEFAULT_CONFIG.revealEndSec;
    const revMax = DEFAULT_CONFIG.revealMaxVal;

    const revealNorm = clamp((t - revStart) / (revEnd - revStart), 0, 1);
    const frontierVal = revealNorm * (revMax + 0.12);
    const isRevealing = t >= revStart && t <= revEnd + 0.35;

    // Bloom unfurls smoothly from 0% -> 100% with gentle organic living breath
    const bloomBase = easeOutCubic(clamp((t - 1.1) / 5.4, 0, 1));
    const breath =
      t > 6.2 ? 0.011 * (Math.sin((t - 6.2) * 0.85) * 0.5 - 0.5) : 0;
    const bloom = clamp(bloomBase + breath, 0, 1);

    // Continuous hypnotic 3D breeze sway (pendulum + subtle Y-axis rotation)
    const pendulumZ =
      Math.sin(t * 0.72) * 0.062 + Math.sin(t * 1.31 + 0.7) * 0.022;
    const idleYaw =
      Math.sin(t * 0.44) * 0.24 + Math.cos(t * 0.23) * 0.09;
    const idlePitch = Math.sin(t * 0.56 + 1.1) * 0.04;

    const totalYaw = idleYaw + this.userYaw + this.hoverParallaxX;
    const totalPitch = idlePitch + this.userPitch + this.hoverParallaxY;
    const totalRoll = pendulumZ;

    const swayDeg =
      Math.abs((totalYaw * 180) / Math.PI) +
      Math.abs((totalRoll * 180) / Math.PI) * 0.4;

    // =========================================================================
    // 2. CAMERA & RESPONSIVE VIEWPORT FRAMING
    // =========================================================================
    const dedicationEl = document.getElementById('dedication-banner');
    const hasDedication =
      dedicationEl !== null && !dedicationEl.classList.contains('hidden');

    // Reserve extra top breathing room when a personalized dedication card is shown
    const topReserve = hasDedication ? 116 : 44;
    const bottomReserve = 82;
    const usableH = Math.max(260, this.cssH - topReserve - bottomReserve);
    const usableW = this.cssW - 36;
    const worldHeight = 2.86; // stem base (-1.62) to rose crown (+1.08) + margin
    const worldWidth = 1.96;

    const camDist = 5.4;
    const focal = 4.6;
    const projUnit = focal / camDist;

    const scaleByH = (usableH * 0.88) / (worldHeight * projUnit);
    const scaleByW = (usableW * 0.88) / (worldWidth * projUnit);
    const worldScale = Math.min(scaleByH, scaleByW);

    const centerX = this.cssW * 0.5;
    const centerY = topReserve + usableH * 0.5;
    // Vertically center [-1.62 .. +1.08] -> midpoint is -0.27 -> shift by +0.27
    const worldOffsetY = 0.27;

    // =========================================================================
    // 3. LIGHTING SETUP
    // =========================================================================
    // Soft front-upper key light
    const keyLen = Math.hypot(0.28, 0.64, 0.72);
    const keyX = 0.28 / keyLen;
    const keyY = 0.64 / keyLen;
    const keyZ = 0.72 / keyLen;

    // Continuously orbiting rim light: [cos(t * 0.8), 0.4, sin(t * 0.8)]
    const rimRawX = Math.cos(t * 0.8);
    const rimRawY = 0.4;
    const rimRawZ = Math.sin(t * 0.8);
    const rimLen = Math.hypot(rimRawX, rimRawY, rimRawZ);
    const rimX = rimRawX / rimLen;
    const rimY = rimRawY / rimLen;
    const rimZ = rimRawZ / rimLen;

    // Rotation terms (Roll Z -> Yaw Y -> Pitch X)
    const cz = Math.cos(totalRoll);
    const sz = Math.sin(totalRoll);
    const cy = Math.cos(totalYaw);
    const sy = Math.sin(totalYaw);
    const cx = Math.cos(totalPitch);
    const sx = Math.sin(totalPitch);

    this.zBuf.fill(-1e9);
    this.charIdxBuf.fill(-1);

    let frontierSumY = 0;
    let frontierCount = 0;

    // =========================================================================
    // 4. PROJECT & SHADE 3D PROCEDURAL SURFACE POINTS INTO ASCII Z-BUFFER
    // =========================================================================
    const geom = this.geometry;
    const cPos = geom.closedPos;
    const oPos = geom.openPos;
    const cNorm = geom.closedNorm;
    const oNorm = geom.openNorm;
    const mats = geom.material;
    const revs = geom.reveal;
    const aos = geom.ao;
    const rimWeights = geom.rimWeight;

    const cols = this.cols;
    const rows = this.rows;
    const charW = this.charW;
    const charH = this.charH;
    const count = geom.count;
    const invBloom = 1 - bloom;

    for (let i = 0; i < count; i++) {
      const revThreshold = revs[i];
      const vis = smoothstep(revThreshold - 0.09, revThreshold + 0.04, frontierVal);
      if (vis <= 0.015) continue;

      const i3 = i * 3;
      const matId = mats[i];

      let px: number;
      let py: number;
      let pz: number;
      let nx: number;
      let ny: number;
      let nz: number;

      if (matId === MATERIAL_PETAL || matId === MATERIAL_SEPAL) {
        px = cPos[i3] * invBloom + oPos[i3] * bloom;
        py = cPos[i3 + 1] * invBloom + oPos[i3 + 1] * bloom;
        pz = cPos[i3 + 2] * invBloom + oPos[i3 + 2] * bloom;

        nx = cNorm[i3] * invBloom + oNorm[i3] * bloom;
        ny = cNorm[i3 + 1] * invBloom + oNorm[i3 + 1] * bloom;
        nz = cNorm[i3 + 2] * invBloom + oNorm[i3 + 2] * bloom;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        nx /= nLen;
        ny /= nLen;
        nz /= nLen;
      } else {
        px = oPos[i3];
        py = oPos[i3 + 1];
        pz = oPos[i3 + 2];
        nx = oNorm[i3];
        ny = oNorm[i3 + 1];
        nz = oNorm[i3 + 2];
      }

      // Gentle breeze flex anchored near stem base (y = -1.62)
      const heightRatio = clamp((py + 1.62) / 2.75, 0, 1);
      const localRoll = totalRoll * (0.22 + 0.78 * heightRatio * heightRatio);
      const lcz = Math.cos(localRoll);
      const lsz = Math.sin(localRoll);

      const relY = py + 1.62;
      const rx0 = px * lcz - relY * lsz;
      const ry0 = px * lsz + relY * lcz - 1.62 + worldOffsetY;
      const rz0 = pz;

      // Apply Yaw (Y) then Pitch (X)
      const rx1 = rx0 * cy + rz0 * sy;
      const rz1 = -rx0 * sy + rz0 * cy;
      const ry2 = ry0 * cx - rz1 * sx;
      const rz2 = ry0 * sx + rz1 * cx;

      // Perspective projection in isotropic CSS pixels (compensates for ~1:2 font ratio)
      const depth = camDist - rz2;
      if (depth < 0.8) continue;
      const persp = (focal / depth) * worldScale;

      const screenX = centerX + rx1 * persp;
      const screenY = centerY - ry2 * persp;

      // Track vertical reveal frontier head_y(t) and emit faint glowing sparks
      const isFrontier = isRevealing && vis > 0.08 && vis < 0.88;
      if (isFrontier) {
        frontierSumY += screenY;
        frontierCount++;
        if (Math.random() < 0.011) {
          this.atmosphere.emitFrontierSpark(screenX, screenY, matId === MATERIAL_PETAL);
        }
      }

      const col = Math.floor(screenX / charW);
      const row = Math.floor(screenY / charH);
      if (col < 0 || col >= cols || row < 0 || row >= rows) continue;

      const cellIdx = row * cols + col;
      if (rz2 <= this.zBuf[cellIdx]) continue;
      this.zBuf[cellIdx] = rz2;

      // Rotate surface normal into view space
      const nrx0 = nx * cz - ny * sz;
      const nry0 = nx * sz + ny * cz;
      const nrz0 = nz;

      const nrx1 = nrx0 * cy + nrz0 * sy;
      const nrz1 = -nrx0 * sy + nrz0 * cy;
      const nry2 = nry0 * cx - nrz1 * sx;
      const nrz2 = nry0 * sx + nrz1 * cx;

      // Two-sided normal handling for thin organic petals, sepals & leaves
      let vnx = nrx1;
      let vny = nry2;
      let vnz = nrz2;
      let backFaceAtten = 1.0;
      if (
        vnz < 0 &&
        (matId === MATERIAL_PETAL ||
          matId === MATERIAL_LEAF ||
          matId === MATERIAL_SEPAL)
      ) {
        vnx = -vnx;
        vny = -vny;
        vnz = -vnz;
        backFaceAtten = 0.84;
      }

      // Soft wrapped Lambert diffuse key light + subtle crimson underside bounce
      // (keeps the rounded lower goblet belly rich ruby instead of crushing to dim dashes)
      const ndKeyRaw = vnx * keyX + vny * keyY + vnz * keyZ;
      const keyDiffuse = clamp((ndKeyRaw + 0.30) / 1.30, 0, 1);
      const underFill =
        matId === MATERIAL_PETAL ? clamp(-vny * 0.5 + 0.25, 0, 0.5) * 0.24 : 0;

      // Blinn-Phong key specular
      const hkX = keyX;
      const hkY = keyY;
      const hkZ = keyZ + 1;
      const hkLen = Math.hypot(hkX, hkY, hkZ) || 1;
      const keySpec = Math.pow(
        Math.max(0, (vnx * hkX + vny * hkY + vnz * hkZ) / hkLen),
        matId === MATERIAL_PETAL ? 16 : 22
      );

      // Orbiting rim light: directional specular + Fresnel grazing edge glow
      const ndRim = Math.max(0, vnx * rimX + vny * rimY + vnz * rimZ);
      const fresnel = Math.pow(clamp(1 - Math.abs(vnz), 0, 1), 1.75);
      const rimSpec =
        Math.pow(ndRim, 1.25) *
        (0.36 + 0.84 * fresnel) *
        (1 + 0.50 * rimWeights[i]);

      // Ambient fill + AO keeps inner petal shadows lush deep burgundy/forest green
      const ao = aos[i];
      const ambient = (matId === MATERIAL_PETAL ? 0.21 : 0.21) * ao;
      const rawLum =
        ambient +
        underFill * ao +
        (keyDiffuse * 0.52 + keySpec * 0.24 + rimSpec * 0.54) * ao * backFaceAtten +
        rimWeights[i] * (0.14 + 0.16 * ndRim);

      const lum = clamp(rawLum, 0.06, 1.0);

      // Frontier reveal flash & subtle specular crest glow
      const revealGlow = isFrontier ? Math.sin(vis * Math.PI) * 0.88 : 0;
      const specGlow = clamp((rimSpec - 0.54) * 0.72 + keySpec * 0.35, 0, 0.58);
      const totalGlow = Math.max(revealGlow, specGlow);

      // Smart ASCII glyph selection:
      // Directional structural glyphs (/, \, -, ~) near grazing petal/leaf contours,
      // denser glyphs (o, 0, 8, #, $, @) on bright highlights
      let charIdx: number;
      if (fresnel > 0.68 && lum > 0.22 && lum < 0.70) {
        const slope = Math.atan2(vny, vnx);
        const absSlope = Math.abs(slope);
        if (absSlope < 0.36 || absSlope > Math.PI - 0.36) {
          charIdx = 2; // '-'
        } else if ((vnx > 0 && vny > 0) || (vnx < 0 && vny < 0)) {
          charIdx = 7; // '/'
        } else if (Math.abs(absSlope - Math.PI * 0.5) < 0.32) {
          charIdx = 3; // '~'
        } else {
          charIdx = 8; // '\'
        }
      } else {
        charIdx = clamp(Math.floor(lum * ASCII_RAMP.length), 0, ASCII_RAMP.length - 1);
      }

      const [r, g, b] =
        matId === MATERIAL_PETAL
          ? samplePetalColor(lum, totalGlow)
          : sampleFoliageColor(lum, totalGlow, matId === MATERIAL_THORN);

      this.charIdxBuf[cellIdx] = charIdx;
      this.colorR[cellIdx] = r;
      this.colorG[cellIdx] = g;
      this.colorB[cellIdx] = b;
      this.alphaBuf[cellIdx] = vis;
      this.glowBuf[cellIdx] = totalGlow;
    }

    // Update atmospheric starfield & frontier sparks
    this.atmosphere.update(dt);

    // =========================================================================
    // 5. FAST COMPOSITE: BACKDROP -> ASCII GRID -> SOFT BLOOM HALOS -> SPARKS
    // =========================================================================
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Deep obsidian background + drifting micro-stars + 4-point starburst glints
    this.atmosphere.drawBackdrop(
      ctx,
      this.cssW,
      this.cssH,
      t,
      centerX,
      centerY,
      bloom
    );

    // Pass A: High-speed ASCII glyph draw (zero shadowBlur overhead)
    this.applyFont();
    let renderedLetters = 0;
    let lastFillStyle = '';

    for (let row = 0; row < rows; row++) {
      const py = row * charH;
      const rowOffset = row * cols;

      for (let col = 0; col < cols; col++) {
        const idx = rowOffset + col;
        const cIdx = this.charIdxBuf[idx];
        if (cIdx < 0) continue;

        renderedLetters++;
        const alpha = this.alphaBuf[idx];
        // Quantize RGB slightly to reduce fillStyle state changes without visible banding
        const r = this.colorR[idx] & 0xfc;
        const g = this.colorG[idx] & 0xfc;
        const b = this.colorB[idx] & 0xfc;

        const style =
          alpha > 0.96
            ? `rgb(${r},${g},${b})`
            : `rgba(${r},${g},${b},${(Math.round(alpha * 20) / 20).toFixed(2)})`;

        if (style !== lastFillStyle) {
          ctx.fillStyle = style;
          lastFillStyle = style;
        }

        ctx.fillText(ASCII_RAMP[cIdx], col * charW, py);
      }
    }

    // Pass B: Lightweight additive glow dots for bright frontier & specular rim highlights
    // (10x faster than per-character ctx.shadowBlur!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let row = 0; row < rows; row += 1) {
      const py = row * charH + charH * 0.5;
      const rowOffset = row * cols;
      for (let col = 0; col < cols; col += 1) {
        const idx = rowOffset + col;
        if (this.charIdxBuf[idx] < 0) continue;
        const glow = this.glowBuf[idx];
        if (glow <= 0.48) continue;

        const alpha = this.alphaBuf[idx] * (glow - 0.44) * 0.32;
        if (alpha <= 0.015) continue;
        const px = col * charW + charW * 0.5;
        ctx.fillStyle = `rgba(${this.colorR[idx]},${this.colorG[idx]},${this.colorB[idx]},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, this.fontSize * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // Pass C: Frontier sparks & faint horizontal scan shimmer at head_y(t)
    const frontierPixelY =
      frontierCount > 0 ? frontierSumY / frontierCount : null;
    this.atmosphere.drawSparks(ctx, frontierPixelY, centerX, worldScale * 1.15);

    return {
      elapsedSec: t,
      bloomPct: bloom * 100,
      swayDeg,
      renderedLetters,
      revealProgress: revealNorm,
      frontierVal: Math.min(revMax, frontierVal),
      rimLight: [rimX, rimY, rimZ],
    };
  }
}
