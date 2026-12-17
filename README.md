# rose.ts — 3D Procedural ASCII Blooming Rose

> Real-time 3D procedural ASCII-art blooming rose rendered onto a high-DPI HTML5 `<canvas>` in a dark terminal aesthetic — **by zakaria bnh**.

## Features
- **3D Procedural Geometry**: Golden-angle Fibonacci multi-layered rose petals with organic edge ripples and recurved lips, S-curved tapered stem with angled thorns, 5-point calyx, and two balanced serrated leaves.
- **Real-Time Z-Buffered ASCII Renderer**: High-DPI canvas rendering with exact monospace aspect-ratio compensation, dynamic front-upper key light, continuously orbiting rim light (`[cos(t * 0.8), 0.4, sin(t * 0.8)]`), and ambient occlusion.
- **Progressive Draw-In Reveal (`0.3s → 5.4s`)**: Smoothstep reveal wave ascending from stem base through leaves and petals with glowing warm-white/rose frontier sparks.
- **Interactive Orbit & Atmospheric Backdrop**: Drag-to-orbit with smooth spring return to organic 3D breeze sway, subtle hover parallax, drifting micro-stars, and 4-point starburst glints.
- **Terminal HUD & Personalization**: Live elapsed timer, bloom/sway/letter telemetry, collapsible dark IDE live-math drawer, FPS mode toggle (`60 fps` live vs locked `30 fps`), and a **Send** modal that builds shareable dedication links (`/?to=Sarah&from=zakaria+bnh&msg=For+you`).

## Local Development

```bash
npm install
npm run dev
```

Build the static production bundle into `dist/`:

```bash
npm run build
npm run preview
```

## Customization

### Change Default Owner / Signature
Edit `src/config.ts`:

```ts
export const DEFAULT_CONFIG: AppConfig = {
  ownerName: 'by zakaria bnh',
  year: '2026',
  commandLabel: './rose.ts',
  ...
};
```

You can also override the signature or add a personal dedication dynamically via URL query parameters:

```text
/?to=Sarah&from=zakaria+bnh&msg=For+you&by=@zakaria
```

## Deploy

### Vercel
1. Push this repository to GitHub (or install the Vercel CLI: `npm i -g vercel`).
2. Run `vercel --prod` or import the repo at [vercel.com/new](https://vercel.com/new).
3. `vercel.json` is preconfigured (`npm run build` → `dist/`).

### Netlify
1. Push this repository to GitHub or install Netlify CLI (`npm i -g netlify-cli`).
2. Run `netlify deploy --prod` or import the repo at [app.netlify.com](https://app.netlify.com).
3. `netlify.toml` is preconfigured (`npm run build` → `dist/`).

### GitHub Pages
1. Run `npm run build` (`vite.config.ts` uses `base: './'` so relative asset paths work seamlessly on subpaths).
2. Publish the generated `dist/` folder using GitHub Actions (`actions/deploy-pages`) or `gh-pages`.

---

Created **by zakaria bnh** • 2026
