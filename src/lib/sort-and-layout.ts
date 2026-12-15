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
  zOrder: number;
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

/** Fast deterministic hash returning 0..1 from string + salt */
function hash01(str: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/** Smooth perceptual spectrum score: Cobalt Blue -> Sky/Teal -> Warm/Vermilion -> Stone -> Night */
export function computeSpectrumScore(photo: PhotoItem): number {
  const { hue, saturation, luminance, isNight } = photo.color;
  if (isNight) {
    return 480 + (1 - luminance) * 100 + ((hue + 120) % 360) * 0.05;
  }
  if (saturation < 0.13) {
    return 370 + (1 - luminance) * 100;
  }
  return (245 - hue + 360) % 360;
}

export function filterPhotos(photos: readonly PhotoItem[], filter: RegionFilter): PhotoItem[] {
  if (filter === "all") return [...photos];
  if (filter === "live") return photos.filter((p) => p.live !== null);
  return photos.filter((p) => p.region === filter);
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
  list.sort((a, b) => {
    const rDiff = REGION_ORDER[a.region] - REGION_ORDER[b.region];
    if (rDiff !== 0) return rDiff;
    return b.capturedAt.localeCompare(a.capturedAt);
  });
  return list;
}

/**
 * Compute organic physical print dimensions (varied sizes like real studio prints:
 * occasional hero larger prints, medium standard prints, slightly compact snapshots).
 */
function organicCardDimensions(photo: PhotoItem, index: number): { w: number; h: number } {
  const aspect = Math.max(0.64, Math.min(1.52, photo.aspect || 0.75));
  const r = hash01(photo.id, 17);

  // Roughly 1 in 6 prints is a hero featured print; others vary gently for natural rhythm
  const isHero = index % 7 === 1 || r > 0.84;
  const isCompact = !isHero && r < 0.28;

  let baseW: number;
  if (aspect > 1.05) {
    // Landscape print
    baseW = isHero ? 300 : isCompact ? 248 : 272;
  } else {
    // Portrait print (93% of collection)
    baseW = isHero ? 268 : isCompact ? 196 : 226;
  }

  const FRAME_X = 16;
  const FRAME_Y = 36;
  const imgW = baseW - FRAME_X;
  const imgH = Math.round(imgW / aspect);
  return { w: baseW, h: imgH + FRAME_Y };
}

/**
 * Organic 2-row horizontal ribbon packer (just like physical photo prints spread across
 * a wide studio light table, never rigid spreadsheet columns and never colliding).
 *
 * Each row tracks its own horizontal cursor (`rowX[r]`) so prints flow naturally left-to-right
 * with varied widths, staggered vertical jitter, and subtle natural rotation (-2.4° .. +2.4°).
 */
function packOrganicHorizontalRibbon(
  items: PhotoItem[],
  startX: number,
  rows = 2
): { cards: CanvasCardPlacement[]; width: number; minY: number; maxY: number } {
  // Base vertical bands for 2 generous rows that fit comfortably inside a 900px desktop viewport
  const ROW_BAND_HEIGHT = 408;
  const rowX = Array.from({ length: rows }, (_, r) => startX + (r % 2 === 1 ? 82 : 0));
  const cards: CanvasCardPlacement[] = [];

  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < items.length; i++) {
    const photo = items[i];
    const { w, h } = organicCardDimensions(photo, i);

    // Pick whichever row currently extends least to the right (keeps the 2-row ribbon balanced & organic)
    let chosenRow = 0;
    for (let r = 1; r < rows; r++) {
      if (rowX[r] < rowX[chosenRow]) chosenRow = r;
    }

    const rJitterY = hash01(photo.id, 41);
    const rGapX = hash01(photo.id, 73);
    const rRot = hash01(photo.id, 97);

    // Subtle organic vertical offset inside the row band (kept bounded so row 0 & row 1 never overlap!)
    const maxVerticalSlack = Math.max(12, ROW_BAND_HEIGHT - h - 38);
    const jitterY = Math.round(rJitterY * Math.min(72, maxVerticalSlack));

    // Row 0 floats slightly lower/varied, row 1 floats nicely underneath with breathing space
    const baseBandY = chosenRow * ROW_BAND_HEIGHT;
    const x = Math.round(rowX[chosenRow]);
    const y = Math.round(baseBandY + jitterY);

    // Natural physical paper rotation (-2.4° .. +2.4°)
    const rotate = +((rRot - 0.5) * 4.6).toFixed(2);

    // Generous, slightly varied horizontal breathing gap between prints (36px .. 74px)
    const gapX = 38 + Math.round(rGapX * 36);
    rowX[chosenRow] = x + w + gapX;

    cards.push({
      photo,
      x,
      y,
      w,
      h,
      rotate,
      zOrder: (i % 5) + 1,
    });

    if (y < minY) minY = y;
    if (y + h > maxY) maxY = y + h;
  }

  const endX = Math.max(...rowX, startX + 300);
  return {
    cards,
    width: endX - startX,
    minY: minY === Infinity ? 0 : minY,
    maxY: maxY === -Infinity ? 760 : maxY,
  };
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
  const padX = 160;
  const padY = 120;
  minX -= padX;
  minY -= padY;
  maxX += padX;
  maxY += padY;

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
  if (sortMode === "place") {
    const groups: RegionSlug[] = ["kanto", "kansai", "korea"];
    const cards: CanvasCardPlacement[] = [];
    const labels: CanvasLabel[] = [];
    const jumpTargets: JumpTarget[] = [];

    let cursorX = 0;
    const clusterGap = 240;

    for (const region of groups) {
      const items = photos
        .filter((p) => p.region === region)
        .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
      if (items.length === 0) continue;

      const meta = REGION_META[region];
      labels.push({
        id: `label-${region}`,
        title: `${meta.title}  ·  ${items.length}`,
        subtitle: meta.subtitle,
        x: cursorX,
        y: -62,
      });

      const packed = packOrganicHorizontalRibbon(items, cursorX, 2);
      cards.push(...packed.cards);

      jumpTargets.push({
        id: region,
        label: meta.title[0] + meta.title.slice(1).toLowerCase(),
        x: cursorX,
        y: -76,
        w: packed.width,
        h: packed.maxY - packed.minY + 120,
      });

      cursorX += packed.width + clusterGap;
    }

    return finalizeBounds(cards, labels, jumpTargets);
  }

  if (sortMode === "color") {
    // Panoramic 2-row horizontal color-spectrum table:
    // Flowing organically left-to-right from Deep Cobalt Blue -> Sky/Teal -> Warm/Vermilion -> Neutral -> Night Neon
    const sorted = [...photos].sort((a, b) => computeSpectrumScore(a) - computeSpectrumScore(b));
    const packed = packOrganicHorizontalRibbon(sorted, 0, 2);

    const findXForScore = (minScore: number, fallbackRatio: number) => {
      const hit = packed.cards.find((c) => computeSpectrumScore(c.photo) >= minScore);
      return hit ? hit.x : Math.round(packed.width * fallbackRatio);
    };

    const zones = [
      { id: "blue", title: "BLUE · SKY", sub: "Cobalt & Winter Daylight", x: 0 },
      { id: "warm", title: "WARM · VERMILION", sub: "Wood, Shrine & Street", x: findXForScore(175, 0.36) },
      { id: "neutral", title: "TONE · STONE", sub: "Muted & Architectural", x: findXForScore(350, 0.72) },
      { id: "night", title: "NIGHT · NEON", sub: "After Dusk & Alleys", x: findXForScore(470, 0.85) },
    ];

    const labels: CanvasLabel[] = zones.map((z) => ({
      id: `color-${z.id}`,
      title: z.title,
      subtitle: z.sub,
      x: z.x,
      y: -62,
    }));

    const jumpTargets: JumpTarget[] = zones.map((z) => ({
      id: z.id,
      label: z.title.split(" · ")[0][0] + z.title.split(" · ")[0].slice(1).toLowerCase(),
      x: z.x,
      y: -76,
      w: Math.max(1200, Math.round(packed.width * 0.16)),
      h: packed.maxY - packed.minY + 120,
    }));

    return finalizeBounds(packed.cards, labels, jumpTargets);
  }

  // sortMode === "time": 2-row horizontal chronological gallery table
  // Major trips (>= 5 photos) stay YYYY.MM; tiny 1-4 photo months merge cleanly under YYYY
  const sorted = sortPhotos(photos, "time", timeDir);
  const monthCounts = new Map<string, number>();
  for (const p of sorted) {
    monthCounts.set(p.yearMonth, (monthCounts.get(p.yearMonth) || 0) + 1);
  }

  const byBucket = new Map<string, PhotoItem[]>();
  for (const p of sorted) {
    const key = (monthCounts.get(p.yearMonth) || 0) >= 5 ? p.yearMonth : p.yearMonth.slice(0, 4);
    const arr = byBucket.get(key) || [];
    arr.push(p);
    byBucket.set(key, arr);
  }

  const cards: CanvasCardPlacement[] = [];
  const labels: CanvasLabel[] = [];
  const jumpTargets: JumpTarget[] = [];

  let cursorX = 0;
  const bandGap = 210;

  for (const [bucket, items] of byBucket.entries()) {
    const regions = Array.from(new Set(items.map((i) => i.regionLabel))).join(" · ");
    labels.push({
      id: `ym-${bucket}`,
      title: `${bucket}  ·  ${items.length}`,
      subtitle: regions,
      x: cursorX,
      y: -62,
    });

    const packed = packOrganicHorizontalRibbon(items, cursorX, 2);
    cards.push(...packed.cards);

    jumpTargets.push({
      id: bucket,
      label: bucket,
      x: cursorX,
      y: -76,
      w: packed.width,
      h: packed.maxY - packed.minY + 120,
    });

    cursorX += packed.width + bandGap;
  }

  return finalizeBounds(cards, labels, jumpTargets);
}
