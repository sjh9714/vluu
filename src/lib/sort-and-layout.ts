import type { PhotoItem, RegionSlug } from "@/types/photo";

export type ViewMode = "canvas" | "grid";
export type SortMode = "place" | "time" | "color";
export type TimeDirection = "desc" | "asc";
export type RegionFilter = "all" | RegionSlug | "live";

export interface CanvasCardPlacement {
  photo: PhotoItem;
  x: number;
  y: number;
  w: number;
  h: number;
  rotate: number;
}

export interface CanvasLabel {
  id: string;
  title: string;
  subtitle: string;
  x: number;
  y: number;
}

export interface JumpTarget {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CanvasLayoutResult {
  cards: CanvasCardPlacement[];
  labels: CanvasLabel[];
  jumpTargets: JumpTarget[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
}

const REGION_ORDER: Record<RegionSlug, number> = {
  kanto: 0,
  kansai: 1,
  korea: 2,
};

const REGION_META: Record<RegionSlug, { title: string; subtitle: string }> = {
  kanto: { title: "KANTO", subtitle: "Tokyo · Hakone · Yokohama · 2025.01" },
  kansai: { title: "KANSAI", subtitle: "Kyoto · Osaka · 2023.12" },
  korea: { title: "KOREA", subtitle: "Songdo · Ganghwa · 2022–2024" },
};

/** Deterministic subtle tilt (-1.15° .. +1.15°) so prints feel physical without messiness */
function deterministicTilt(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const norm = ((h >>> 0) % 1000) / 1000; // 0..1
  return +((norm - 0.5) * 2.2).toFixed(2);
}

export function filterPhotos(photos: readonly PhotoItem[], filter: RegionFilter): PhotoItem[] {
  if (filter === "all") return [...photos];
  if (filter === "live") return photos.filter((p) => p.live !== null);
  return photos.filter((p) => p.region === filter);
}

/**
 * Smooth perceptual spectrum key (no split blue wrap-around):
 * - Daylight vivid colors: Deep Cobalt Blue (245°) -> Sky Blue (200°) -> Cyan/Teal (175°)
 *   -> Green (120°) -> Gold/Warm (45°) -> Vermilion/Red (0°/355°) -> Magenta (310°)
 * - Low-saturation stone/interiors: bridged cleanly between warm neutrals and twilight
 * - Night frames: grouped at the end, sorted bright neon -> deep nocturnal
 */
export function computeSpectrumScore(photo: PhotoItem): number {
  const { hue, saturation, luminance, isNight } = photo.color;
  if (isNight) {
    return 480 + (1 - luminance) * 100 + ((hue + 120) % 360) * 0.05;
  }
  if (saturation < 0.13) {
    return 370 + (1 - luminance) * 100;
  }
  // Walk backwards around the hue wheel starting from 245° (deep cobalt blue)
  // 245° -> 0, 210° -> 35, 195° -> 50, 120° -> 125, 40° -> 205, 10° -> 235, 350° -> 255, 290° -> 315
  const walked = (245 - hue + 360) % 360;
  return walked;
}

export function sortPhotos(
  photos: readonly PhotoItem[],
  sortMode: SortMode,
  timeDir: TimeDirection
): PhotoItem[] {
  const list = [...photos];
  if (sortMode === "time") {
    list.sort((a, b) =>
      timeDir === "desc"
        ? b.capturedAt.localeCompare(a.capturedAt)
        : a.capturedAt.localeCompare(b.capturedAt)
    );
    return list;
  }
  if (sortMode === "color") {
    list.sort((a, b) => computeSpectrumScore(a) - computeSpectrumScore(b));
    return list;
  }
  // place
  list.sort((a, b) => {
    const rDiff = REGION_ORDER[a.region] - REGION_ORDER[b.region];
    if (rDiff !== 0) return rDiff;
    return b.capturedAt.localeCompare(a.capturedAt);
  });
  return list;
}

function cardSizeForPhoto(photo: PhotoItem, baseWidth = 216): { w: number; h: number } {
  const aspect = Math.max(0.58, Math.min(1.55, photo.aspect || 0.75));
  if (aspect > 1.05) {
    // Landscape print slightly wider so visual area balances vertical prints
    const w = Math.round(baseWidth * 1.24);
    const h = Math.round(w / aspect);
    return { w, h };
  }
  const w = baseWidth;
  const h = Math.round(w / aspect);
  return { w, h };
}

function packMasonryCluster(
  items: PhotoItem[],
  originX: number,
  originY: number,
  cols: number,
  colWidth: number,
  gapX: number,
  gapY: number,
  useTilt: boolean
): { cards: CanvasCardPlacement[]; width: number; height: number } {
  const colHeights = new Array<number>(cols).fill(0);
  const cards: CanvasCardPlacement[] = [];
  const FRAME_PAD_X = 14;
  const FRAME_PAD_Y = 34;

  for (const photo of items) {
    // Pick shortest column
    let minCol = 0;
    for (let c = 1; c < cols; c++) {
      if (colHeights[c] < colHeights[minCol]) minCol = c;
    }

    const aspect = Math.max(0.62, Math.min(1.5, photo.aspect || 0.75));
    const imgW = colWidth - FRAME_PAD_X;
    const imgH = Math.round(imgW / aspect);
    const cardW = colWidth;
    const cardH = imgH + FRAME_PAD_Y;

    const x = originX + minCol * (colWidth + gapX);
    const y = originY + colHeights[minCol];

    cards.push({
      photo,
      x,
      y,
      w: cardW,
      h: cardH,
      rotate: useTilt ? deterministicTilt(photo.id) : 0,
    });

    colHeights[minCol] += cardH + gapY;
  }

  const width = cols * colWidth + Math.max(0, cols - 1) * gapX;
  const height = Math.max(200, ...colHeights) - gapY;
  return { cards, width, height };
}

function finalizeBounds(
  cards: CanvasCardPlacement[],
  labels: CanvasLabel[],
  jumpTargets: JumpTarget[]
): CanvasLayoutResult {
  if (cards.length === 0) {
    return {
      cards: [],
      labels: [],
      jumpTargets: [],
      bounds: { minX: 0, minY: 0, maxX: 1200, maxY: 800, width: 1200, height: 800 },
    };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of cards) {
    if (c.x < minX) minX = c.x;
    if (c.y < minY) minY = c.y;
    if (c.x + c.w > maxX) maxX = c.x + c.w;
    if (c.y + c.h > maxY) maxY = c.y + c.h;
  }
  for (const l of labels) {
    if (l.y - 24 < minY) minY = l.y - 24;
  }
  const pad = 140;
  minX -= pad;
  minY -= pad;
  maxX += pad;
  maxY += pad;

  return {
    cards,
    labels,
    jumpTargets,
    bounds: { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY },
  };
}

export function computeCanvasLayout(
  photos: readonly PhotoItem[],
  sortMode: SortMode,
  timeDir: TimeDirection
): CanvasLayoutResult {
  const COL_W = 228;
  const GAP_X = 30;
  const GAP_Y = 30;

  if (sortMode === "place") {
    const groups: RegionSlug[] = ["kanto", "kansai", "korea"];
    const cards: CanvasCardPlacement[] = [];
    const labels: CanvasLabel[] = [];
    const jumpTargets: JumpTarget[] = [];

    let cursorX = 0;
    const islandGap = 210;

    for (const region of groups) {
      const items = photos
        .filter((p) => p.region === region)
        .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
      if (items.length === 0) continue;

      const cols = items.length >= 60 ? 8 : items.length >= 20 ? 5 : Math.min(2, items.length);
      const meta = REGION_META[region];
      labels.push({
        id: `label-${region}`,
        title: `${meta.title}  ·  ${items.length}`,
        subtitle: meta.subtitle,
        x: cursorX,
        y: -58,
      });

      const packed = packMasonryCluster(items, cursorX, 0, cols, COL_W, GAP_X, GAP_Y, true);
      cards.push(...packed.cards);

      jumpTargets.push({
        id: region,
        label: meta.title[0] + meta.title.slice(1).toLowerCase(),
        x: cursorX,
        y: -70,
        w: packed.width,
        h: packed.height + 90,
      });

      cursorX += packed.width + islandGap;
    }

    return finalizeBounds(cards, labels, jumpTargets);
  }

  if (sortMode === "color") {
    // Sweeping panoramic column-major color field:
    // Left -> Right follows continuous perceptual spectrum: Cobalt Blue -> Sky/Cyan -> Warm/Vermilion -> Neutral -> Night
    // Inside each vertical column, brightest on top -> deepest on bottom!
    const sorted = [...photos].sort((a, b) => computeSpectrumScore(a) - computeSpectrumScore(b));
    const total = sorted.length;
    const cols = Math.max(4, Math.min(18, Math.ceil(total / 8)));
    const perCol = Math.ceil(total / cols);

    const cards: CanvasCardPlacement[] = [];
    const labels: CanvasLabel[] = [];
    const jumpTargets: JumpTarget[] = [];

    const bandWidth = COL_W + 24;
    const colMeta: { startX: number; maxY: number; avgScore: number }[] = [];

    for (let c = 0; c < cols; c++) {
      const slice = sorted.slice(c * perCol, (c + 1) * perCol);
      if (slice.length === 0) continue;
      // Brightest -> darkest vertically within each color band
      slice.sort((a, b) => b.color.luminance - a.color.luminance);

      const x = c * bandWidth;
      let y = 0;
      for (const photo of slice) {
        const aspect = Math.max(0.62, Math.min(1.5, photo.aspect || 0.75));
        const imgW = COL_W - 14;
        const imgH = Math.round(imgW / aspect);
        const cardH = imgH + 34;

        cards.push({
          photo,
          x,
          y,
          w: COL_W,
          h: cardH,
          rotate: 0,
        });
        y += cardH + 24;
      }

      const avgScore = slice.reduce((acc, p) => acc + computeSpectrumScore(p), 0) / slice.length;
      colMeta.push({ startX: x, maxY: y, avgScore });
    }

    const maxH = Math.max(800, ...colMeta.map((m) => m.maxY));
    const totalW = colMeta.length * bandWidth;

    const findColX = (minScore: number, fallbackRatio: number) => {
      const found = colMeta.find((m) => m.avgScore >= minScore);
      return found ? found.startX : Math.round(totalW * fallbackRatio);
    };

    const zones = [
      { id: "blue", title: "BLUE · SKY", sub: "Cobalt & Winter Daylight", x: 0 },
      { id: "warm", title: "WARM · VERMILION", sub: "Wood, Shrine & Street", x: findColX(175, 0.4) },
      { id: "neutral", title: "TONE · STONE", sub: "Muted & Architectural", x: findColX(350, 0.7) },
      { id: "night", title: "NIGHT · NEON", sub: "After Dusk & Alleys", x: findColX(470, 0.84) },
    ];
    for (const z of zones) {
      labels.push({
        id: `color-${z.id}`,
        title: z.title,
        subtitle: z.sub,
        x: z.x,
        y: -58,
      });
      jumpTargets.push({
        id: z.id,
        label: z.title.split(" · ")[0][0] + z.title.split(" · ")[0].slice(1).toLowerCase(),
        x: z.x,
        y: -70,
        w: Math.max(700, Math.round(totalW * 0.28)),
        h: maxH,
      });
    }

    return finalizeBounds(cards, labels, jumpTargets);
  }

  // sortMode === "time": chronological bands grouped by yearMonth
  const sorted = sortPhotos(photos, "time", timeDir);
  const byMonth = new Map<string, PhotoItem[]>();
  for (const p of sorted) {
    const arr = byMonth.get(p.yearMonth) || [];
    arr.push(p);
    byMonth.set(p.yearMonth, arr);
  }

  const cards: CanvasCardPlacement[] = [];
  const labels: CanvasLabel[] = [];
  const jumpTargets: JumpTarget[] = [];

  let cursorX = 0;
  const bandGap = 180;

  for (const [ym, items] of byMonth.entries()) {
    const cols = items.length >= 60 ? 8 : items.length >= 20 ? 5 : Math.min(2, items.length);
    const regions = Array.from(new Set(items.map((i) => i.regionLabel))).join(" · ");

    labels.push({
      id: `ym-${ym}`,
      title: `${ym}  ·  ${items.length}`,
      subtitle: regions,
      x: cursorX,
      y: -58,
    });

    const packed = packMasonryCluster(items, cursorX, 0, cols, COL_W, GAP_X, GAP_Y, false);
    cards.push(...packed.cards);

    jumpTargets.push({
      id: ym,
      label: ym,
      x: cursorX,
      y: -70,
      w: packed.width,
      h: packed.height + 90,
    });

    cursorX += packed.width + bandGap;
  }

  return finalizeBounds(cards, labels, jumpTargets);
}

// Keep unused helper reference clean if needed for future grid sizing
export { cardSizeForPhoto };
