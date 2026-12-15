"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { PhotoItem } from "@/types/photo";

interface LightboxProps {
  photos: readonly PhotoItem[];
  currentId: string | null;
  originRect: DOMRect | null;
  onClose: () => void;
  onNavigate: (id: string) => void;
}

type Phase = "entering" | "open" | "closing";

function computeStageBox(photo: PhotoItem, vw: number, vh: number) {
  const maxW = Math.min(vw * (vw < 640 ? 0.92 : 0.82), 1440);
  const maxH = vh * 0.78;
  const aspect = photo.width / Math.max(1, photo.height);

  let w = maxW;
  let h = w / aspect;
  if (h > maxH) {
    h = maxH;
    w = h * aspect;
  }
  return {
    w: Math.round(w),
    h: Math.round(h),
    cx: vw / 2,
    cy: vh / 2,
  };
}

function computeFlipTransform(rect: DOMRect | null, stage: { w: number; h: number; cx: number; cy: number }) {
  if (!rect || rect.width < 10 || rect.height < 10) {
    return "translate3d(0px, 14px, 0) scale(0.92)";
  }
  const rectCx = rect.left + rect.width / 2;
  const rectCy = rect.top + rect.height / 2;
  const dx = rectCx - stage.cx;
  const dy = rectCy - stage.cy;
  const sx = rect.width / Math.max(1, stage.w);
  const sy = rect.height / Math.max(1, stage.h);
  const s = Math.max(0.08, Math.min(1.2, (sx + sy) / 2));
  return `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${s.toFixed(4)})`;
}

export function Lightbox({
  photos,
  currentId,
  originRect,
  onClose,
  onNavigate,
}: LightboxProps) {
  const index = currentId ? photos.findIndex((p) => p.id === currentId) : -1;
  const photo = index >= 0 ? photos[index] : null;

  const [phase, setPhase] = useState<Phase>("entering");
  const [flipTransform, setFlipTransform] = useState<string>("translate3d(0px, 0px, 0) scale(0.94)");
  const [navGlide, setNavGlide] = useState<number>(0);
  const [playingLive, setPlayingLive] = useState(false);
  const [decodedFullSrc, setDecodedFullSrc] = useState<string | null>(null);
  const [vp, setVp] = useState({ w: 1440, h: 900 });

  const touchStartX = useRef<number | null>(null);
  const closingTimerRef = useRef<number | null>(null);
  const openedOnceRef = useRef(false);

  const prevPhoto = index > 0 ? photos[index - 1] : null;
  const nextPhoto = index >= 0 && index < photos.length - 1 ? photos[index + 1] : null;

  useEffect(() => {
    const sync = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);

  const stage = useMemo(() => {
    if (!photo) return { w: 600, h: 800, cx: vp.w / 2, cy: vp.h / 2 };
    return computeStageBox(photo, vp.w, vp.h);
  }, [photo, vp.w, vp.h]);

  // FLIP zoom-in animation when Lightbox first opens
  useEffect(() => {
    if (!photo) {
      openedOnceRef.current = false;
      return;
    }

    if (!openedOnceRef.current) {
      openedOnceRef.current = true;
      const curVp = { w: window.innerWidth, h: window.innerHeight };
      const initialStage = computeStageBox(photo, curVp.w, curVp.h);
      setPhase("entering");
      setFlipTransform(computeFlipTransform(originRect, initialStage));

      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setPhase("open");
          setFlipTransform("translate3d(0px, 0px, 0) scale(1)");
        });
      });

      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }
  }, [photo, originRect]);

  // Decode full-res WebP off the main thread so there is ZERO frame drop or pop
  useEffect(() => {
    if (!photo) return;
    setPlayingLive(false);
    setDecodedFullSrc(null);

    let cancelled = false;
    const img = new Image();
    img.decoding = "async";
    img.src = photo.full;

    const finish = () => {
      if (!cancelled) setDecodedFullSrc(photo.full);
    };

    if (typeof img.decode === "function") {
      img.decode().then(finish).catch(() => {
        if (!cancelled) setDecodedFullSrc(photo.full);
      });
    } else {
      img.onload = finish;
    }

    return () => {
      cancelled = true;
    };
  }, [photo]);

  // Preload adjacent full-res photos quietly
  useEffect(() => {
    if (!photo) return;
    [prevPhoto, nextPhoto].forEach((adj) => {
      if (!adj) return;
      const img = new Image();
      img.decoding = "async";
      img.src = adj.full;
    });
  }, [photo, prevPhoto, nextPhoto]);

  // Smooth reverse FLIP close back to the live thumbnail behind the lightbox
  const requestClose = useCallback(() => {
    if (!photo || phase === "closing") return;
    setPlayingLive(false);

    const thumbEl = document.querySelector<HTMLElement>(`[data-photo-img="${photo.id}"]`);
    let targetRect: DOMRect | null = null;
    if (thumbEl) {
      const r = thumbEl.getBoundingClientRect();
      // Only morph back if thumbnail is currently visible inside viewport
      const inView =
        r.width > 12 &&
        r.height > 12 &&
        r.right > 0 &&
        r.left < window.innerWidth &&
        r.bottom > 0 &&
        r.top < window.innerHeight;
      if (inView) targetRect = r;
    }

    const curStage = computeStageBox(photo, window.innerWidth, window.innerHeight);
    setPhase("closing");
    setFlipTransform(
      targetRect
        ? computeFlipTransform(targetRect, curStage)
        : "translate3d(0px, 12px, 0) scale(0.93)"
    );

    if (closingTimerRef.current) window.clearTimeout(closingTimerRef.current);
    closingTimerRef.current = window.setTimeout(() => {
      closingTimerRef.current = null;
      openedOnceRef.current = false;
      onClose();
    }, 270);
  }, [photo, phase, onClose]);

  useEffect(() => {
    return () => {
      if (closingTimerRef.current) window.clearTimeout(closingTimerRef.current);
    };
  }, []);

  const triggerSlide = useCallback((dir: -1 | 1, targetId: string) => {
    setNavGlide(dir * 22);
    onNavigate(targetId);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setNavGlide(0));
    });
  }, [onNavigate]);

  const goPrev = useCallback(() => {
    if (prevPhoto && phase === "open") triggerSlide(-1, prevPhoto.id);
  }, [prevPhoto, phase, triggerSlide]);

  const goNext = useCallback(() => {
    if (nextPhoto && phase === "open") triggerSlide(1, nextPhoto.id);
  }, [nextPhoto, phase, triggerSlide]);

  useEffect(() => {
    if (!photo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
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
  }, [photo, requestClose, goPrev, goNext]);

  if (!photo) return null;

  const isVisible = phase === "open";
  const exifParts = [
    photo.camera,
    photo.focalLength,
    photo.aperture,
    photo.iso ? `ISO ${photo.iso}` : null,
  ].filter(Boolean);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${photo.place} — ${photo.dateLabel}`}
      className="fixed inset-0 z-50 flex flex-col justify-between text-[#F2F1ED]"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose();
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
      {/* Pure Opaque Darkroom Scrim (zero bleed-through from background UI) */}
      <div
        aria-hidden="true"
        onClick={requestClose}
        className="fixed inset-0 bg-[#09090B] pointer-events-auto"
        style={{
          opacity: isVisible ? 0.99 : 0,
          transition:
            phase === "closing"
              ? "opacity 240ms cubic-bezier(0.32, 0.72, 0, 1)"
              : "opacity 320ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      />

      {/* Top Close Button */}
      <div
        className="relative z-10 flex items-center justify-end px-4 sm:px-6 pt-4"
        style={{
          opacity: isVisible ? 1 : 0,
          transition: "opacity 220ms ease",
        }}
      >
        <button
          type="button"
          onClick={requestClose}
          aria-label="Close viewer (Esc)"
          className="flex items-center justify-center w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Centered Fixed-Aspect Stage with FLIP Shared-Element Morph */}
      <div
        className="relative z-10 flex-1 flex items-center justify-center min-h-0 pointer-events-none"
      >
        {prevPhoto && (
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous photo"
            style={{ opacity: isVisible ? 1 : 0, transition: "opacity 220ms ease" }}
            className="pointer-events-auto hidden sm:flex absolute left-5 top-1/2 -translate-y-1/2 z-20 w-10 h-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div
          className="pointer-events-auto relative overflow-hidden shadow-2xl will-change-transform"
          style={{
            width: stage.w,
            height: stage.h,
            backgroundColor: photo.color.hex,
            transform:
              phase === "open" && navGlide !== 0
                ? `translate3d(${navGlide}px, 0px, 0) scale(1)`
                : flipTransform,
            opacity: phase === "closing" ? 0.15 : 1,
            transition:
              phase === "entering"
                ? "none"
                : phase === "closing"
                  ? "transform 260ms cubic-bezier(0.32, 0.72, 0, 1), opacity 230ms ease"
                  : navGlide !== 0
                    ? "none"
                    : "transform 380ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease",
          }}
        >
          {/* Cached thumbnail always present underneath -> 0ms instant pixels during zoom */}
          <img
            src={photo.thumb}
            alt={`${photo.place} — ${photo.dateLabel}`}
            draggable={false}
            className="absolute inset-0 w-full h-full object-cover select-none"
          />

          {/* Decoded full-res WebP fades seamlessly on top with zero layout shift */}
          {decodedFullSrc === photo.full && (
            <img
              src={photo.full}
              alt={`${photo.place} — ${photo.dateLabel}`}
              draggable={false}
              className="absolute inset-0 w-full h-full object-cover select-none"
            />
          )}

          {photo.live && playingLive && (
            <video
              src={photo.live}
              autoPlay
              playsInline
              muted
              onEnded={() => setPlayingLive(false)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
        </div>

        {nextPhoto && (
          <button
            type="button"
            onClick={goNext}
            aria-label="Next photo"
            style={{ opacity: isVisible ? 1 : 0, transition: "opacity 220ms ease" }}
            className="pointer-events-auto hidden sm:flex absolute right-5 top-1/2 -translate-y-1/2 z-20 w-10 h-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Single Whisper-Quiet Bottom EXIF Strip (mobile shows compact second line for camera optics) */}
      <footer
        className="relative z-10 px-4 sm:px-8 pb-5 pt-2 flex flex-col md:flex-row md:items-center md:justify-between gap-1.5 md:gap-4 text-[12px] text-[#B8B6AE]"
        style={{
          opacity: isVisible ? 1 : 0,
          transform: isVisible ? "translate3d(0,0,0)" : "translate3d(0,8px,0)",
          transition: "opacity 260ms ease 60ms, transform 300ms cubic-bezier(0.22,1,0.36,1) 60ms",
        }}
      >
        <div className="flex items-center justify-between md:justify-start gap-2.5">
          <div className="flex items-center gap-2">
            <span className="text-[#F2F1ED] font-medium">{photo.place}</span>
            <span className="opacity-35">·</span>
            <span className="font-mono-meta text-[11px]">{photo.dateLabel}</span>
          </div>

          <div className="flex md:hidden items-center gap-2.5">
            {photo.live && (
              <button
                type="button"
                onClick={() => setPlayingLive((v) => !v)}
                aria-pressed={playingLive}
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono-meta text-[10px] tracking-[0.08em] border transition-colors cursor-pointer ${
                  playingLive
                    ? "bg-[#E5A93C] text-[#09090B] border-[#E5A93C] font-medium"
                    : "bg-white/8 text-[#F2F1ED] border-white/15"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    playingLive ? "bg-[#09090B] animate-pulse" : "bg-[#E5A93C]"
                  }`}
                />
                <span>{playingLive ? "PLAYING" : "LIVE"}</span>
              </button>
            )}
            <span className="font-mono-meta text-[10.5px] text-[#7D7B74]">
              {String(index + 1).padStart(3, "0")} / {String(photos.length).padStart(3, "0")}
            </span>
          </div>
        </div>

        {exifParts.length > 0 && (
          <div className="flex items-center gap-2 font-mono-meta text-[10.5px] md:text-[11px] text-[#8E8C84] md:text-[#9A9890]">
            {exifParts.join("  ·  ")}
          </div>
        )}

        <div className="hidden md:flex items-center gap-3">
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
