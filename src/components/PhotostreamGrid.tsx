"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PhotoItem } from "@/types/photo";
import {
  filterPhotos,
  sortPhotos,
  type RegionFilter,
  type SortMode,
  type TimeDirection,
} from "@/lib/sort-and-layout";

interface PhotostreamGridProps {
  photos: readonly PhotoItem[];
  sortMode: SortMode;
  timeDir: TimeDirection;
  regionFilter: RegionFilter;
  onFilterChange: (filter: RegionFilter) => void;
  onSelectPhoto: (photo: PhotoItem, originRect: DOMRect | null) => void;
}

const prefetchedGridFull = new Set<string>();
function prefetchFull(url: string) {
  if (prefetchedGridFull.has(url)) return;
  prefetchedGridFull.add(url);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
}

function useColumnCount(): number {
  const [cols, setCols] = useState(5);
  useEffect(() => {
    const calc = () => {
      const w = window.innerWidth;
      if (w >= 1280) setCols(5);
      else if (w >= 1024) setCols(4);
      else if (w >= 768) setCols(3);
      else setCols(2);
    };
    calc();
    window.addEventListener("resize", calc);
    return () => window.removeEventListener("resize", calc);
  }, []);
  return cols;
}

function distributeRowMajorMasonry(items: PhotoItem[], colCount: number): PhotoItem[][] {
  const columns: PhotoItem[][] = Array.from({ length: colCount }, () => []);
  const heights = new Array<number>(colCount).fill(0);

  for (const photo of items) {
    let minIdx = 0;
    for (let i = 1; i < colCount; i++) {
      if (heights[i] < heights[minIdx]) minIdx = i;
    }
    columns[minIdx].push(photo);
    const invAspect = photo.height / Math.max(1, photo.width);
    heights[minIdx] += Math.min(1.65, Math.max(0.6, invAspect));
  }
  return columns;
}

function GridPhotoTile({
  photo,
  onSelect,
}: {
  photo: PhotoItem;
  onSelect: (p: PhotoItem, rect: DOMRect | null) => void;
}) {
  const tileRef = useRef<HTMLButtonElement | null>(null);

  return (
    <button
      ref={tileRef}
      type="button"
      data-photo-img={photo.id}
      onMouseEnter={() => prefetchFull(photo.full)}
      onPointerDown={() => prefetchFull(photo.full)}
      onClick={() => onSelect(photo, tileRef.current?.getBoundingClientRect() ?? null)}
      className="group relative block w-full overflow-hidden cursor-pointer focus:outline-none focus-visible:ring-2"
      style={{
        backgroundColor: photo.color.hex,
        aspectRatio: `${photo.width} / ${photo.height}`,
      }}
      aria-label={`${photo.place} (${photo.dateLabel})`}
    >
      <img
        src={photo.thumb}
        alt={`${photo.place} — ${photo.dateLabel}`}
        loading="lazy"
        decoding="async"
        className="w-full h-full object-cover block transition-transform duration-500 ease-out group-hover:scale-[1.025]"
        style={{
          backgroundImage: `url(${photo.blurDataURL})`,
          backgroundSize: "cover",
        }}
      />
      {photo.live && (
        <span
          className="absolute top-2.5 right-2.5 w-1.5 h-1.5 rounded-full ring-2 ring-black/25 opacity-85"
          style={{ backgroundColor: "var(--accent-live)" }}
          title="Live Photo"
        />
      )}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 opacity-0 group-hover:opacity-100 transition-opacity duration-200 bg-gradient-to-t from-black/65 via-black/20 to-transparent px-3 pt-8 pb-2.5 flex items-end justify-between gap-2 text-white">
        <span className="text-[11.5px] font-medium truncate">{photo.place.split(",")[0]}</span>
        <span className="font-mono-meta text-[10px] opacity-85 shrink-0">
          {photo.live ? "LIVE · " : ""}
          {photo.yearMonth}
        </span>
      </div>
    </button>
  );
}

function MasonryWall({
  items,
  cols,
  onSelect,
}: {
  items: PhotoItem[];
  cols: number;
  onSelect: (p: PhotoItem, rect: DOMRect | null) => void;
}) {
  const buckets = useMemo(() => distributeRowMajorMasonry(items, cols), [items, cols]);
  return (
    <div
      className="grid gap-2 items-start"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {buckets.map((colItems, cIdx) => (
        <div key={cIdx} className="flex flex-col gap-2">
          {colItems.map((photo) => (
            <GridPhotoTile key={photo.id} photo={photo} onSelect={onSelect} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function PhotostreamGrid({
  photos,
  sortMode,
  timeDir,
  regionFilter,
  onFilterChange,
  onSelectPhoto,
}: PhotostreamGridProps) {
  const cols = useColumnCount();

  const counts = useMemo(
    () => ({
      all: photos.length,
      kanto: photos.filter((p) => p.region === "kanto").length,
      kansai: photos.filter((p) => p.region === "kansai").length,
      korea: photos.filter((p) => p.region === "korea").length,
      live: photos.filter((p) => p.live !== null).length,
    }),
    [photos]
  );

  const visible = useMemo(() => {
    const filtered = filterPhotos(photos, regionFilter);
    return sortPhotos(filtered, sortMode, timeDir);
  }, [photos, regionFilter, sortMode, timeDir]);

  const placeSections = useMemo(() => {
    if (sortMode !== "place" || regionFilter !== "all") return null;
    const order = [
      { key: "kanto", title: "Kanto", sub: "Tokyo · Hakone · Yokohama · 2025.01" },
      { key: "kansai", title: "Kansai", sub: "Kyoto · Osaka · 2023.12" },
      { key: "korea", title: "Korea", sub: "Songdo · Ganghwa · 2022–2024" },
    ] as const;
    return order
      .map((g) => ({
        ...g,
        items: visible.filter((p) => p.region === g.key),
      }))
      .filter((g) => g.items.length > 0);
  }, [sortMode, regionFilter, visible]);

  const filterChips: { id: RegionFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    { id: "kanto", label: "Kanto", count: counts.kanto },
    { id: "kansai", label: "Kansai", count: counts.kansai },
    { id: "korea", label: "Korea", count: counts.korea },
    { id: "live", label: "Live", count: counts.live },
  ];

  return (
    <main
      className="min-h-[calc(100vh-3.5rem)] pb-16"
      style={{ backgroundColor: "var(--grid-bg)" }}
    >
      <div className="px-3 sm:px-6 pt-3 pb-2.5 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
          {filterChips.map((chip) => {
            const active = regionFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => onFilterChange(chip.id)}
                aria-pressed={active}
                className="flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer border"
                style={{
                  backgroundColor: active ? "var(--ink)" : "transparent",
                  color: active ? "var(--surface-solid)" : "var(--ink-muted)",
                  borderColor: active ? "var(--ink)" : "var(--border)",
                }}
              >
                <span>{chip.label}</span>
                <span className="font-mono-meta text-[10.5px] opacity-70">{chip.count}</span>
              </button>
            );
          })}
        </div>

        <div className="hidden sm:flex items-center gap-2 font-mono-meta text-[11px]" style={{ color: "var(--ink-subtle)" }}>
          <span>
            {sortMode === "color"
              ? "COLOR SPECTRUM"
              : sortMode === "place"
                ? "BY REGION"
                : timeDir === "desc"
                  ? "NEWEST FIRST"
                  : "OLDEST FIRST"}
          </span>
        </div>
      </div>

      {placeSections ? (
        <div className="px-2 sm:px-3 space-y-10 mt-2">
          {placeSections.map((sec) => (
            <section key={sec.key}>
              <div
                className="px-2 sm:px-3 mb-3 flex items-baseline justify-between border-b pb-2"
                style={{ borderColor: "var(--border)" }}
              >
                <div className="flex items-baseline gap-2.5">
                  <h2
                    className="text-[13px] font-semibold tracking-[0.06em] uppercase"
                    style={{ color: "var(--ink)" }}
                  >
                    {sec.title}
                  </h2>
                  <span className="font-mono-meta text-[11px]" style={{ color: "var(--ink-muted)" }}>
                    {sec.sub}
                  </span>
                </div>
                <span className="font-mono-meta text-[11px]" style={{ color: "var(--ink-subtle)" }}>
                  {sec.items.length}
                </span>
              </div>
              <MasonryWall items={sec.items} cols={cols} onSelect={onSelectPhoto} />
            </section>
          ))}
        </div>
      ) : (
        <div className="px-2 sm:px-3 mt-1">
          <MasonryWall items={visible} cols={cols} onSelect={onSelectPhoto} />
        </div>
      )}
    </main>
  );
}
