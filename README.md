# Retro Model Viewer

**ISO-VIEWER 95** — a standalone Next.js app for previewing **GLB / GLTF** buildings and props in a **fixed isometric** view, then exporting **PNG sprites** and **sliced ZIP** tiles for retro / tile-based games.

Inspired by the isometric export workflow from the **Pogicity** city-builder project, packaged here as its own small tool with no backend and **no API keys**.

![Stack](https://img.shields.io/badge/Next.js-14-black?style=flat-square&logo=next.js)
![Three.js](https://img.shields.io/badge/Three.js-r167-black?style=flat-square&logo=threedotjs)

## Features

- **Drag & drop** or file picker for `.glb` / `.gltf` (including companion textures via multi-file pick).
- **Win95-style** control panel: scale, position, floor grid size, tile width presets (32–512 px), lighting presets, toon / plastic / standard shading.
- **Orbit** the camera, **reset to isometric**, optional **spin** preview.
- **Export** a **512×512** PNG with transparent-friendly setup.
- **Slice ZIP** — export per-tile PNGs for multi-tile lots.

## Requirements

- **Node.js** 18+ (LTS recommended)
- **npm** (or use `pnpm` / `yarn` if you prefer)

## Quick start

```bash
git clone https://github.com/twofactor/retro-model-viewer.git
cd retro-model-viewer
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

| Command        | Description                    |
| -------------- | ------------------------------ |
| `npm run dev`  | Development server (hot reload) |
| `npm run build` | Production build               |
| `npm run start` | Run production build locally   |
| `npm run lint`  | ESLint                         |

## Project layout

- `app/page.tsx` — Shell UI + `useEffect` bootstrap
- `app/viewer.ts` — Three.js scene, controls, export logic
- `app/viewer-ui.css` — Retro panel styling
- `public/3d/` — Optional sample `.glb` assets for quick tests

## Security & privacy

- **No environment variables** are required for local use.
- Do **not** commit `.env` files with secrets; this repo’s `.gitignore` ignores `.env` and `.env*.local`.
- The viewer loads **Draco** decoders from Google’s public CDN (`gstatic.com`) when needed for compressed meshes — no credentials involved.

## License

Use and modify as you like for your projects. If this helped, a star on the repo is appreciated.
