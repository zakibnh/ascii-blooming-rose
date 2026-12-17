/**
 * Atmospheric Backdrop & Frontier Spark Effects
 * - Deep obsidian drifting micro-stars
 * - 4-point astronomical cross/starburst glints (thin rays + soft radial core)
 * - Warm-white / rose-pink sparks emitted along the active reveal frontier head_y(t)
 */

interface MicroStar {
  x: number; // normalized [0..1]
  y: number;
  vx: number;
  vy: number;
  radius: number;
  baseAlpha: number;
  phase: number;
  speed: number;
  color: string;
}

interface StarburstGlint {
  x: number; // normalized [0..1]
  y: number;
  size: number;
  phase: number;
  speed: number;
  tint: 'warm' | 'rose' | 'cool';
}

interface FrontierSpark {
  x: number; // CSS pixel coords
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  isRose: boolean;
}

export class AtmosphereSystem {
  private stars: MicroStar[] = [];
  private glints: StarburstGlint[] = [];
  private sparks: FrontierSpark[] = [];
  private readonly maxSparks = 140;

  constructor() {
    this.initBackdrop();
  }

  private initBackdrop(): void {
    // Deterministic seeded PRNG so layout is always balanced & aesthetic
    let seed = 20260417;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const starColors = ['#e8ecff', '#ffd6e0', '#ffffff', '#c9d6ff', '#ffe8d6'];

    // ~76 subtle drifting micro-stars
    for (let i = 0; i < 76; i++) {
      this.stars.push({
        x: rand(),
        y: rand(),
        vx: (rand() - 0.5) * 0.0022,
        vy: -0.0012 - rand() * 0.0028,
        radius: 0.45 + rand() * 1.15,
        baseAlpha: 0.14 + rand() * 0.34,
        phase: rand() * Math.PI * 2,
        speed: 0.6 + rand() * 1.6,
        color: starColors[Math.floor(rand() * starColors.length)],
      });
    }

    // 11 delicate 4-point cross/starburst glints framed around the rose silhouette
    // Kept gently outside the dead-center core so they frame the rose atmospherically
    const glintCoords: Array<[number, number, number, 'warm' | 'rose' | 'cool']> = [
      [0.16, 0.18, 13, 'warm'],
      [0.82, 0.21, 15, 'rose'],
      [0.24, 0.34, 10, 'cool'],
      [0.76, 0.38, 11, 'warm'],
      [0.12, 0.56, 12, 'rose'],
      [0.88, 0.54, 14, 'cool'],
      [0.22, 0.74, 11, 'warm'],
      [0.78, 0.72, 13, 'rose'],
      [0.36, 0.14, 9, 'cool'],
      [0.64, 0.15, 10, 'warm'],
      [0.84, 0.84, 9, 'warm'],
    ];

    for (const [gx, gy, size, tint] of glintCoords) {
      this.glints.push({
        x: gx,
        y: gy,
        size,
        phase: rand() * Math.PI * 2,
        speed: 0.75 + rand() * 1.15,
        tint,
      });
    }
  }

  public clearSparks(): void {
    this.sparks.length = 0;
  }

  /**
   * Emits a faint glowing warm-white or rose spark along the active reveal frontier.
   */
  public emitFrontierSpark(px: number, py: number, isPetalRegion: boolean): void {
    if (this.sparks.length >= this.maxSparks) return;
    const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.9;
    const speed = 10 + Math.random() * 28;
    this.sparks.push({
      x: px + (Math.random() - 0.5) * 8,
      y: py + (Math.random() - 0.5) * 5,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 8,
      life: 0,
      maxLife: 0.45 + Math.random() * 0.65,
      size: 1.0 + Math.random() * 1.9,
      isRose: isPetalRegion ? Math.random() < 0.65 : Math.random() < 0.35,
    });
  }

  public update(dt: number): void {
    // Drift micro-stars slowly upward
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.x < 0) s.x += 1;
      else if (s.x > 1) s.x -= 1;
      if (s.y < 0) s.y += 1;
      else if (s.y > 1) s.y -= 1;
    }

    // Advance frontier sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= 0.96;
      sp.vy = sp.vy * 0.96 - 6 * dt; // subtle buoyant lift
    }
  }

  /**
   * Draws deep obsidian background, subtle radial nebula aura, micro-stars, and 4-point glints.
   */
  public drawBackdrop(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    timeSec: number,
    roseCenterX: number,
    roseCenterY: number,
    bloomAmt: number
  ): void {
    // Deep obsidian base (#040406)
    ctx.fillStyle = '#040406';
    ctx.fillRect(0, 0, w, h);

    // Ultra-subtle atmospheric rose-crimson aura behind the bloom
    const auraRadius = Math.min(w, h) * 0.48;
    const auraGrad = ctx.createRadialGradient(
      roseCenterX,
      roseCenterY - auraRadius * 0.12,
      2,
      roseCenterX,
      roseCenterY - auraRadius * 0.12,
      auraRadius
    );
    const auraAlpha = 0.035 + 0.045 * bloomAmt;
    auraGrad.addColorStop(0, `rgba(185, 24, 52, ${auraAlpha.toFixed(4)})`);
    auraGrad.addColorStop(0.55, `rgba(60, 10, 22, ${(auraAlpha * 0.4).toFixed(4)})`);
    auraGrad.addColorStop(1, 'rgba(4, 4, 6, 0)');
    ctx.fillStyle = auraGrad;
    ctx.fillRect(0, 0, w, h);

    // Drifting micro-stars
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      const twinkle = 0.55 + 0.45 * Math.sin(timeSec * s.speed + s.phase);
      const alpha = s.baseAlpha * twinkle;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h, s.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4-point cross / starburst glints
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.glints.length; i++) {
      const g = this.glints[i];
      const pulse = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(timeSec * g.speed + g.phase), 2.4);
      const gx = g.x * w;
      const gy = g.y * h;
      const len = g.size * (0.72 + 0.38 * pulse);

      let coreColor = 'rgba(255, 246, 232, ';
      let rayColor = 'rgba(255, 232, 210, ';
      if (g.tint === 'rose') {
        coreColor = 'rgba(255, 190, 206, ';
        rayColor = 'rgba(255, 118, 145, ';
      } else if (g.tint === 'cool') {
        coreColor = 'rgba(225, 238, 255, ';
        rayColor = 'rgba(170, 204, 255, ';
      }

      const alpha = 0.14 + 0.36 * pulse;

      // Soft radial core
      const coreR = len * 0.36;
      const radGrad = ctx.createRadialGradient(gx, gy, 0, gx, gy, coreR);
      radGrad.addColorStop(0, `${coreColor}${(alpha * 1.15).toFixed(3)})`);
      radGrad.addColorStop(0.45, `${rayColor}${(alpha * 0.42).toFixed(3)})`);
      radGrad.addColorStop(1, `${rayColor}0)`);
      ctx.fillStyle = radGrad;
      ctx.beginPath();
      ctx.arc(gx, gy, coreR, 0, Math.PI * 2);
      ctx.fill();

      // Horizontal light ray
      const hGrad = ctx.createLinearGradient(gx - len, gy, gx + len, gy);
      hGrad.addColorStop(0, `${rayColor}0)`);
      hGrad.addColorStop(0.5, `${coreColor}${(alpha * 0.95).toFixed(3)})`);
      hGrad.addColorStop(1, `${rayColor}0)`);
      ctx.fillStyle = hGrad;
      ctx.fillRect(gx - len, gy - 0.55, len * 2, 1.1);

      // Vertical light ray
      const vGrad = ctx.createLinearGradient(gx, gy - len * 1.2, gx, gy + len * 1.2);
      vGrad.addColorStop(0, `${rayColor}0)`);
      vGrad.addColorStop(0.5, `${coreColor}${(alpha * 0.95).toFixed(3)})`);
      vGrad.addColorStop(1, `${rayColor}0)`);
      ctx.fillStyle = vGrad;
      ctx.fillRect(gx - 0.55, gy - len * 1.2, 1.1, len * 2.4);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /**
   * Draws glowing warm-white & rose sparks along the active draw-in frontier.
   */
  public drawSparks(
    ctx: CanvasRenderingContext2D,
    frontierPixelY: number | null,
    centerX: number,
    spanX: number
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Very subtle warm horizon gleam right along the active vertical drawing frontier head_y(t)
    if (frontierPixelY !== null) {
      const scanGrad = ctx.createLinearGradient(
        centerX - spanX * 0.55,
        frontierPixelY,
        centerX + spanX * 0.55,
        frontierPixelY
      );
      scanGrad.addColorStop(0, 'rgba(255, 130, 155, 0)');
      scanGrad.addColorStop(0.5, 'rgba(255, 224, 218, 0.14)');
      scanGrad.addColorStop(1, 'rgba(255, 130, 155, 0)');
      ctx.fillStyle = scanGrad;
      ctx.fillRect(centerX - spanX * 0.55, frontierPixelY - 1.2, spanX * 1.1, 2.4);
    }

    for (let i = 0; i < this.sparks.length; i++) {
      const sp = this.sparks[i];
      const t = sp.life / sp.maxLife;
      const fade = Math.sin(Math.min(1, t) * Math.PI) * (1 - t * 0.35);
      const r = sp.size * (1.2 - 0.5 * t);

      const glowR = r * 4.2;
      const grad = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, glowR);
      if (sp.isRose) {
        grad.addColorStop(0, `rgba(255, 232, 236, ${(fade * 0.9).toFixed(3)})`);
        grad.addColorStop(0.35, `rgba(255, 118, 146, ${(fade * 0.55).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255, 80, 115, 0)');
      } else {
        grad.addColorStop(0, `rgba(255, 250, 238, ${(fade * 0.92).toFixed(3)})`);
        grad.addColorStop(0.38, `rgba(255, 214, 178, ${(fade * 0.5).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(255, 180, 140, 0)');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
