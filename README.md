# VLUU

Personal photo archive with a dual **Spatial Canvas (Light Table)** and **Photostream Grid** interface.

- **Dual View**: Switch between free pan/zoom Spatial Canvas and portrait-first Photostream Grid (`V` shortcut).
- **3 Arrangements**: Sort both views by **Place** (GPS clusters), **Color** (perceptual spectrum), or **Time** (EXIF chronological).
- **Live Photos & EXIF**: Lazy-loaded H.264 Live Photo playback and single-line EXIF metadata in the lightbox.
- **Themes**: Studio Light and Darkroom Dark mode.

## Commands

```bash
pnpm install
pnpm dev              # http://localhost:4322
pnpm typecheck        # tsc --noEmit
pnpm lint             # eslint
pnpm build            # static export -> out/
pnpm verify:assets    # verify generated media files
```

## Adding Photos

Drop new folders or images (HEIC/JPG/PNG + optional Live `.mov`) into a folder and run:

```bash
node scripts/ingest.mjs /path/to/photos
pnpm verify:assets
```
