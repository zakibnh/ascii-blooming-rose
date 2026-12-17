import './style.css';
import { RoseAsciiRenderer } from './rose/renderer.ts';
import { TerminalHud } from './ui/hud.ts';

function bootstrap(): void {
  const canvas = document.getElementById('rose-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('Missing #rose-canvas element');
  }

  let locked30Fps = false;
  let renderer: RoseAsciiRenderer;

  const hud = new TerminalHud({
    onReplay: () => {
      renderer.replay();
    },
    onToggleFpsMode: () => {
      locked30Fps = !locked30Fps;
      return locked30Fps;
    },
  });

  renderer = new RoseAsciiRenderer(canvas, () => {
    hud.hideDragHint();
  });

  // Re-measure font metrics once webfont finishes loading
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      renderer.resize();
    });
  }

  let resizeTimer: number | undefined;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => renderer.resize(), 60);
  });

  // Smooth RAF loop with live EMA FPS meter and optional 30fps cinematic throttle
  let lastFrameMs = performance.now();
  let lastRenderMs = lastFrameMs;
  let smoothedFps = 60;

  const frame = (nowMs: number) => {
    requestAnimationFrame(frame);

    const sinceRender = nowMs - lastRenderMs;
    if (locked30Fps && sinceRender < 32.5) {
      return;
    }

    const dtSec = Math.max(0.001, (nowMs - lastFrameMs) / 1000);
    lastFrameMs = nowMs;
    lastRenderMs = nowMs;

    const instFps = 1 / dtSec;
    smoothedFps = smoothedFps * 0.9 + Math.min(instFps, 120) * 0.1;

    const telemetry = renderer.stepAndRender(dtSec);
    hud.update(telemetry, smoothedFps, nowMs);
  };

  requestAnimationFrame(frame);
}

bootstrap();
