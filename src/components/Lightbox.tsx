"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { PhotoItem } from "@/types/photo";

interface LightboxProps {
  photos: readonly PhotoItem[];
  currentId: string | null;
  onClose: () => void;
  onNavigate: (id: string) => void;
}

export function Lightbox({ photos, currentId, onClose, onNavigate }: LightboxProps) {
  const index = currentId ? photos.findIndex((p) => p.id === currentId) : -1;
  const photo = index >= 0 ? photos[index] : null;

  const [playingLive, setPlayingLive] = useState(false);
  const [fullLoaded, setFullLoaded] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const prevPhoto = index > 0 ? photos[index - 1] : null;
  const nextPhoto = index >= 0 && index < photos.length - 1 ? photos[index + 1] : null;

  // Reset per-photo state on change
  useEffect(() => {
    setPlayingLive(false);
    setFullLoaded(false);
  }, [currentId]);

  // Preload adjacent full-res WebP images for instant navigation
  useEffect(() => {
    if (!photo) return;
    [prevPhoto, nextPhoto].forEach((adj) => {
      if (!adj) return;
      const img = new Image();
      img.src = adj.full;
    });
  }, [photo, prevPhoto, nextPhoto]);

  const goPrev = useCallback(() => {
    if (prevPhoto) onNavigate(prevPhoto.id);
  }, [prevPhoto, onNavigate]);

  const goNext = useCallback(() => {
    if (nextPhoto) onNavigate(nextPhoto.id);
  }, [nextPhoto, onNavigate]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!photo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") goPrev();
      else if (e.key === "ArrowRight") goNext();
      else if (e.key === " " && photo.live) {
        e.preventDefault();
        setPlayingLive((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [photo, onClose, goPrev, goNext]);

  if (!photo) return null;

  const exifParts = [photo.camera, photo.focalLength, photo.aperture, photo.iso ? `ISO ${photo.iso}` : null].filter(
    Boolean
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${photo.place} — ${photo.dateLabel}`}
      className="fixed inset-0 z-50 flex flex-col justify-between bg-[#09090B]/95 backdrop-blur-xl text-[#F2F1ED]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartX.current === null) return;
        const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
        touchStartX.current = null;
        if (dx > 52) goPrev();
        else if (dx < -52) goNext();
      }}
    >
      {/* Top Close Button (whisper quiet) */}
      <div className="flex items-center justify-end px-4 sm:px-6 pt-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close viewer (Esc)"
          className="flex items-center justify-center w-9 h-9 rounded-full bg-white/8 hover:bg-white/15 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Main Photo Stage (~88% of viewport) */}
      <div
        className="relative flex-1 flex items-center justify-center px-4 sm:px-16 py-2 min-h-0"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {prevPhoto && (
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous photo"
            className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 items-center justify-center rounded-full bg-white/8 hover:bg-white/16 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div className="relative max-w-full max-h-full flex items-center justify-center">
          {/* Instant thumb placeholder underneath while full WebP loads */}
          <img
            src={photo.thumb}
            alt=""
            aria-hidden="true"
            className={`max-w-[92vw] sm:max-w-[82vw] max-h-[79vh] w-auto h-auto object-contain select-none transition-opacity duration-200 ${
              fullLoaded ? "opacity-0 absolute inset-0" : "opacity-100"
            }`}
          />
          <img
            src={photo.full}
            alt={`${photo.place} — ${photo.dateLabel}`}
            onLoad={() => setFullLoaded(true)}
            className={`max-w-[92vw] sm:max-w-[82vw] max-h-[79vh] w-auto h-auto object-contain select-none shadow-2xl transition-opacity duration-200 ${
              fullLoaded ? "opacity-100" : "opacity-0"
            }`}
          />

          {photo.live && playingLive && (
            <video
              ref={videoRef}
              src={photo.live}
              autoPlay
              playsInline
              muted
              onEnded={() => setPlayingLive(false)}
              className="absolute inset-0 w-full h-full object-contain shadow-2xl"
            />
          )}
        </div>

        {nextPhoto && (
          <button
            type="button"
            onClick={goNext}
            aria-label="Next photo"
            className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 z-10 w-10 h-10 items-center justify-center rounded-full bg-white/8 hover:bg-white/16 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Single Whisper-Quiet Bottom EXIF Line */}
      <footer className="px-4 sm:px-8 pb-5 pt-2 flex items-center justify-between gap-4 flex-wrap text-[12px] text-[#B8B6AE]">
        <div className="flex items-center gap-2.5">
          <span className="text-[#F2F1ED] font-medium">{photo.place}</span>
          <span className="opacity-35">·</span>
          <span className="font-mono-meta text-[11px]">{photo.dateLabel}</span>
        </div>

        <div className="hidden md:flex items-center gap-2 font-mono-meta text-[11px] text-[#9A9890]">
          {exifParts.join("  ·  ")}
        </div>

        <div className="flex items-center gap-3 ml-auto md:ml-0">
          {photo.live && (
            <button
              type="button"
              onClick={() => setPlayingLive((v) => !v)}
              aria-pressed={playingLive}
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono-meta text-[10.5px] tracking-[0.08em] border transition-colors cursor-pointer ${
                playingLive
                  ? "bg-[#E5A93C] text-[#09090B] border-[#E5A93C] font-medium"
                  : "bg-white/8 text-[#F2F1ED] border-white/15 hover:bg-white/15"
              }`}
              title="Play Live Photo (Space)"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  playingLive ? "bg-[#09090B] animate-pulse" : "bg-[#E5A93C]"
                }`}
              />
              <span>{playingLive ? "PLAYING" : "LIVE"}</span>
            </button>
          )}
          <span className="font-mono-meta text-[11px] text-[#7D7B74]">
            {String(index + 1).padStart(3, "0")} / {String(photos.length).padStart(3, "0")}
          </span>
        </div>
      </footer>
    </div>
  );
}
