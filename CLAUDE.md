# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

DnDj is a Tauri 2 + Vue 3 + TypeScript desktop application for D&D streaming/presentation. It lets users create profiles with scene buttons (web URLs or local images) displayed on specific monitors, and manage background music via YouTube links. Profiles can be exported/imported as `.dndj` ZIP archives.

## Commands

**Package manager:** Yarn

| Command       | Purpose                                               |
| ------------- | ----------------------------------------------------- |
| `yarn dev`    | Start Vite dev server (frontend only, port 1420)      |
| `yarn build`  | TypeScript type-check + build frontend with Vite      |
| `yarn tdev`   | Run full desktop app in dev mode (Tauri + hot-reload) |
| `yarn tbuild` | Build production desktop app with Tauri               |

No linting or testing tools are configured. TypeScript strict mode is enabled (`noUnusedLocals`, `noUnusedParameters`).

## Architecture

### Frontend/Backend Split

The frontend (Vue 3, in `src/`) communicates with the Rust backend (`src-tauri/`) exclusively via Tauri IPC (`invoke` calls). The Rust side handles all system-level operations: file I/O, ZIP packing/unpacking, and window management.

### State Management — Composables

All state lives in `src/composables/`:

- **`useStore.ts`** — thin wrapper around the Tauri Store plugin, persisting to `<AppData>/dndj/dndj.json`
- **`useProfiles.ts`** — profile CRUD, active profile selection
- **`useMusicPlayer.ts`** — audio playback state and control
- **`useMonitors.ts`** — monitor enumeration via Tauri
- **`useWindowLauncher.ts`** — creates/reuses viewer `WebviewWindow` instances per monitor
- **`useImportExport.ts`** — triggers Rust ZIP import/export commands

### Component Hierarchy

```
App.vue
├── TopBar.vue          (profile selector, monitor controls, import/export)
│   └── UpdateBadge.vue (current version, update check and install)
├── ScenesPanel.vue     (scene button grid)
│   ├── ButtonCard.vue
│   └── ButtonFormModal.vue
├── MusicPanel.vue      (music button grid)
│   ├── MusicCard.vue
│   └── MusicFormModal.vue
└── MusicPlayer.vue     (hidden audio player element)
```

### Data Model (`src/types.ts`)

```typescript
Profile { id, name, buttons: LinkButton[], musicButtons: MusicButton[] }
LinkButton { id, label, url, imagePath?, imageMode?, monitorIndex, fullscreen }
MusicButton { id, label, youtubeUrl }
Monitor { name, position: {x,y}, size: {width,height}, scaleFactor }
```

`imageMode: false` → display a web URL in a viewer window; `imageMode: true` → display a local image file.

### Viewer Windows

Clicking a scene button creates or reuses a `WebviewWindow` (one per monitor). The frontend calls Tauri's `navigate_webview` command to reuse existing windows. Images are passed as base64-encoded query parameters in the viewer URL.

### Import/Export (.dndj files)

- **Export:** Frontend sends button data; Rust packs `buttons.json` + referenced images into a ZIP
- **Import:** Rust extracts the ZIP, copies images to `<AppData>/dndj/scene_images/`, rewrites `imagePath` fields to absolute local paths, then returns merged data to the frontend

### Storage

- Persistent store: `<AppData>/dndj/dndj.json` (Tauri Store plugin)
- Store keys: `profiles` (array), `activeProfileId` (string)
- Extracted images: `<AppData>/dndj/scene_images/`
- ID generation: `Date.now().toString(36) + Math.random().toString(36).slice(2)`

### Releases and updates

- The version lives only in `package.json`; `tauri.conf.json` points to it
- `yarn version --minor && git push --follow-tags` → the `v*` tag runs `.github/workflows/release.yml`, which publishes the signed NSIS installer and `latest.json` to GitHub Releases
- Installed copies read `latest.json` on startup (`plugins.updater` in `tauri.conf.json`)
- `src-tauri/tauri.release.conf.json` turns signing on; it needs `TAURI_SIGNING_PRIVATE_KEY`, so only the workflow uses it
- The `@tauri-apps/plugin-updater` and `tauri-plugin-updater` minor versions must match
- Do not change `productName` or `identifier`: updates would install next to the old copy and lose its data

## Key Configuration

- **Vite:** port 1420, HMR on 1421, `src-tauri/**` excluded from watch
- **Tauri:** main window 800×600, CSP rules defined in `tauri.conf.json`, asset protocol enabled for local file access
- **TypeScript:** ES2020 target, module resolution: bundler, strict mode
