# Lily Flower (`lily-flower-1`)

An interactive single-page generative particle-art experience that grows and blooms a unique 3D lily flower from a deterministic seed in WebGL.

**Live Preview:** https://lily-1.netlify.app/

## Features

- **Deterministic Seeded Specimens** — Each seed generates a distinct lily across botanical archetypes (`oriental`, `stargazer`, `trumpet`, `martagon`, `asiatic`, `celestial`), floral color palettes, foliage greens, petal proportions and ruffling, throat spotting, side buds, bloom openness, selective glow, and particle drift.
- **Animated Creation & Bloom** — Particles weave into the stem, arching veined leaves, closed bud, and side buds before unfurling from outer sepals to inner petals and luminous pollen anthers. Switching seeds dissolves the current specimen into stardust as the next lily forms.
- **Interactive 3D Orbit** — Drag to rotate freely around the flower, scroll to zoom, and watch the camera slowly orbit continuously (`prefers-reduced-motion` is respected).
- **Shareable Seeds** — Open a specific specimen directly by passing `?seed=<number>` in the URL (for example, `https://lily-1.netlify.app/?seed=482917`).
- **Minimalist Interface** — Displays only the **Lily Flower** title and current **Seed #** at the top left, paired with a **New Seed** button at the top right.

## Tech Stack

- [React 19](https://react.dev/) & [TypeScript](https://www.typescriptlang.org/)
- [Three.js](https://threejs.org/) (`WebGLRenderer`, `OrbitControls`, `EffectComposer`, `UnrealBloomPass`) & custom GLSL shaders
- [Vite](https://vite.dev/)

## Getting Started

```bash
npm install
npm run dev
```

### Other Scripts

- `npm run build` — Type-checks with `tsc -b` and builds the production bundle into `dist/`.
- `npm run preview` — Serves the production build locally for previewing.

## Project Structure

```text
├── index.html
├── public/
│   └── favicon.svg
└── src/
    ├── App.tsx              # Minimalist overlay & stage lifecycle
    ├── index.css            # Layout, typography, and theme tokens
    ├── main.tsx             # React entry point
    └── lily/
        ├── prng.ts          # Deterministic Mulberry32 PRNG
        ├── genome.ts        # Seeded lily traits, archetypes & palettes
        ├── geometry.ts      # 3D botanical particle cloud generator
        ├── shaders.ts       # Custom vertex/fragment & backdrop shaders
        └── LilyStage.ts     # Three.js scene, OrbitControls & UnrealBloom
```
