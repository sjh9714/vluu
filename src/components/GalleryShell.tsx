"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { PhotoItem } from "@/types/photo";
import {
  filterPhotos,
  sortPhotos,
  type RegionFilter,
  type SortMode,
  type TimeDirection,
  type ViewMode,
} from "@/lib/sort-and-layout";
import { TopBar } from "./TopBar";
import { SpatialCanvas } from "./SpatialCanvas";
import { PhotostreamGrid } from "./PhotostreamGrid";
import { Lightbox } from "./Lightbox";

interface GalleryShellProps {
  photos: readonly PhotoItem[];
}

export function GalleryShell({ photos }: GalleryShellProps) {
  const [viewMode, setViewMode] = useState<ViewMode>("canvas");
  const [sortMode, setSortMode] = useState<SortMode>("place");
  const [timeDir, setTimeDir] = useState<TimeDirection>("desc");
  const [regionFilter, setRegionFilter] = useState<RegionFilter>("all");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [activePhotoId, setActivePhotoId] = useState<string | null>(null);
  const [originRect, setOriginRect] = useState<DOMRect | null>(null);
  const [resetSignal, setResetSignal] = useState(0);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlView = params.get("view");
    const urlSort = params.get("sort");
    const urlPhoto = params.get("p");

    if (urlView === "grid" || urlView === "canvas") {
      setViewMode(urlView);
    } else {
      setViewMode(window.innerWidth >= 900 ? "canvas" : "grid");
    }

    if (urlSort === "place" || urlSort === "color" || urlSort === "time") {
      setSortMode(urlSort);
    }

    if (urlPhoto && photos.some((p) => p.id === urlPhoto)) {
      setActivePhotoId(urlPhoto);
    }

    const currentTheme = document.documentElement.getAttribute("data-theme");
    if (currentTheme === "dark" || currentTheme === "light") {
      setTheme(currentTheme);
    }

    setHydrated(true);
  }, [photos]);

  const openPhoto = useCallback((photo: PhotoItem, rect: DOMRect | null) => {
    setOriginRect(rect);
    setActivePhotoId(photo.id);
    const url = new URL(window.location.href);
    url.searchParams.set("p", photo.id);
    window.history.replaceState(null, "", url.toString());
  }, []);

  const closePhoto = useCallback(() => {
    setActivePhotoId(null);
    setOriginRect(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("p");
    window.history.replaceState(null, "", url.toString());
  }, []);

  const navigatePhoto = useCallback((id: string) => {
    setActivePhotoId(id);
    const url = new URL(window.location.href);
    url.searchParams.set("p", id);
    window.history.replaceState(null, "", url.toString());
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", next);
      try {
        localStorage.setItem("vluu-theme", next);
      } catch {}
      return next;
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (activePhotoId) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "v" || e.key === "V") {
        setViewMode((prev) => (prev === "canvas" ? "grid" : "canvas"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activePhotoId]);

  const lightboxSequence = useMemo(() => {
    const base = viewMode === "grid" ? filterPhotos(photos, regionFilter) : photos;
    return sortPhotos(base, sortMode, timeDir);
  }, [photos, viewMode, regionFilter, sortMode, timeDir]);

  const handleResetHome = useCallback(() => {
    setRegionFilter("all");
    if (viewMode === "canvas") {
      setResetSignal((n) => n + 1);
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [viewMode]);

  return (
    <div className="min-h-screen w-full">
      <TopBar
        totalCount={photos.length}
        viewMode={viewMode}
        sortMode={sortMode}
        timeDir={timeDir}
        theme={theme}
        onResetHome={handleResetHome}
        onViewChange={setViewMode}
        onSortChange={setSortMode}
        onToggleTimeDir={() => setTimeDir((d) => (d === "desc" ? "asc" : "desc"))}
        onToggleTheme={handleToggleTheme}
      />

      {hydrated ? (
        viewMode === "canvas" ? (
          <SpatialCanvas
            photos={photos}
            sortMode={sortMode}
            timeDir={timeDir}
            resetSignal={resetSignal}
            onSelectPhoto={openPhoto}
          />
        ) : (
          <PhotostreamGrid
            photos={photos}
            sortMode={sortMode}
            timeDir={timeDir}
            regionFilter={regionFilter}
            onFilterChange={setRegionFilter}
            onSelectPhoto={openPhoto}
          />
        )
      ) : (
        <div
          className="w-screen h-screen canvas-dots"
          aria-busy="true"
          aria-label="Loading gallery"
        />
      )}

      <Lightbox
        photos={lightboxSequence}
        currentId={activePhotoId}
        originRect={originRect}
        onClose={closePhoto}
        onNavigate={navigatePhoto}
      />
    </div>
  );
}
