"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import type { PhotoItem } from "@/types/photo";
import {
  computeCanvasLayout,
  type CanvasCardPlacement,
  type JumpTarget,
  type SortMode,
  type TimeDirection,
} from "@/lib/sort-and-layout";

interface SpatialCanvasProps {
  photos: readonly PhotoItem[];
  sortMode: SortMode;
  timeDir: TimeDirection;
  onSelectPhoto: (photo: PhotoItem, originRect: DOMRect | null) => void;
}

interface Camera {
  x: number;
  y: number;
  scale: number;
}

const MIN_SCALE = 0.14;
const MAX_SCALE = 1.95;

const prefetchedFull = new Set<string>();
function prefetchFullImage(url: string) {
  if (prefetchedFull.has(url)) return;
  prefetchedFull.add(url);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function CanvasPrintCard({
  card,
  isInteracting,
  onSelect,
}: {
  card: CanvasCardPlacement;
  isInteracting: boolean;
  onSelect: (p: PhotoItem, rect: DOMRect | null) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const [playLive, setPlayLive] = useState(false);
  const dwellRef = useRef<number | null>(null);
  const imgBoxRef = useRef<HTMLDivElement | null>(null);
  const { photo, x, y, w, h, rotate, zOrder } = card;

  useEffect(() => {
    return () => {
      if (dwellRef.current) window.clearTimeout(dwellRef.current);
    };
  }, []);

  const handleEnter = () => {
    setHovered(true);
    prefetchFullImage(photo.full);
    if (photo.live && !isInteracting) {
      dwellRef.current = window.setTimeout(() => setPlayLive(true), 420);
    }
  };

  const handleLeave = () => {
    setHovered(false);
    setPlayLive(false);
    if (dwellRef.current) {
      window.clearTimeout(dwellRef.current);
      dwellRef.current = null;
    }
  };

  const imgH = h - 36;

  return (
    <button
      type="button"
      data-photo-card={photo.id}
      onPointerDown={() => prefetchFullImage(photo.full)}
      onClick={() => onSelect(photo, imgBoxRef.current?.getBoundingClientRect() ?? null)}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      className="canvas-card absolute top-0 left-0 p-[8px] pb-[28px] text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
      style={{
        width: w,
        height: h,
        transform: `translate3d(${x}px, ${y}px, 0) rotate(${hovered ? 0 : rotate}deg) scale(${hovered ? 1.035 : 1})`,
        zIndex: hovered ? 30 : zOrder,
      }}
      aria-label={`${photo.place} (${photo.dateLabel})`}
    >
      <div
        ref={imgBoxRef}
        data-photo-img={photo.id}
        className="relative w-full overflow-hidden"
        style={{
          height: imgH,
          backgroundColor: photo.color.hex,
        }}
      >
        <img
          src={photo.thumb}
          alt={`${photo.place} — ${photo.dateLabel}`}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="w-full h-full object-cover block select-none pointer-events-none"
          style={{
            backgroundImage: `url(${photo.blurDataURL})`,
            backgroundSize: "cover",
          }}
        />
        {photo.live && playLive && (
          <video
            src={photo.live}
            autoPlay
            loop
            muted
            playsInline
            className="absolute inset-0 w-full h-full object-cover pointer-events-none"
          />
        )}
        {photo.live && (
          <span
            className="absolute top-2 right-2 w-2 h-2 rounded-full ring-2 ring-black/25"
            style={{ backgroundColor: "var(--accent-live)" }}
            title="Live Photo"
          />
        )}
      </div>

      <div
        className="absolute bottom-[8px] left-[10px] right-[10px] flex items-center justify-between font-mono-meta text-[9.5px] leading-none"
        style={{ color: "var(--ink-muted)" }}
      >
        <span className="truncate max-w-[155px]">{photo.place.split(",")[0]}</span>
        <span style={{ color: "var(--ink-subtle)" }}>{photo.plate}</span>
      </div>
    </button>
  );
}

export function SpatialCanvas({
  photos,
  sortMode,
  timeDir,
  onSelectPhoto,
}: SpatialCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);

  const layout = useMemo(
    () => computeCanvasLayout(photos, sortMode, timeDir),
    [photos, sortMode, timeDir]
  );

  const camRef = useRef<Camera>({ x: 72, y: 120, scale: 0.82 });
  const [camHud, setCamHud] = useState<Camera>({ x: 72, y: 120, scale: 0.82 });
  const [vpSize, setVpSize] = useState({ w: 1440, h: 900 });
  const [isDragging, setIsDragging] = useState(false);
  const [activeJump, setActiveJump] = useState<string>("all");

  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    vx: number;
    vy: number;
    moved: number;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    vx: 0,
    vy: 0,
    moved: 0,
  });

  const animRafRef = useRef<number | null>(null);
  const hudTimerRef = useRef<number | null>(null);

  const applyCamera = useCallback((next: Camera, immediateHud = false) => {
    camRef.current = next;
    if (worldRef.current) {
      worldRef.current.style.transform = `translate3d(${next.x}px, ${next.y}px, 0) scale(${next.scale})`;
    }
    if (immediateHud) {
      setCamHud({ ...next });
    } else if (hudTimerRef.current === null) {
      hudTimerRef.current = window.setTimeout(() => {
        hudTimerRef.current = null;
        setCamHud({ ...camRef.current });
      }, 45);
    }
  }, []);

  const cancelAnim = useCallback(() => {
    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
  }, []);

  const animateCameraTo = useCallback(
    (target: Camera, duration = 520) => {
      cancelAnim();
      const start = { ...camRef.current };
      const t0 = performance.now();
      const easeOutQuint = (t: number) => 1 - Math.pow(1 - t, 5);

      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / duration);
        const e = easeOutQuint(p);
        applyCamera(
          {
            x: start.x + (target.x - start.x) * e,
            y: start.y + (target.y - start.y) * e,
            scale: start.scale + (target.scale - start.scale) * e,
          },
          p === 1
        );
        if (p < 1) {
          animRafRef.current = requestAnimationFrame(step);
        } else {
          animRafRef.current = null;
        }
      };
      animRafRef.current = requestAnimationFrame(step);
    },
    [applyCamera, cancelAnim]
  );

  useEffect(() => {
    const update = () => {
      const el = containerRef.current;
      if (el) {
        setVpSize({ w: el.clientWidth, h: el.clientHeight });
      }
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  // Frame the 2-row panoramic ribbon comfortably within viewport height so user immediately scrolls right
  const computeRibbonCamera = useCallback(
    (h: number, worldStartX = 0): Camera => {
      const ribbonHeight = 910; // label + 2 organic rows
      const scale = clamp((h - 150) / ribbonHeight, 0.54, 0.92);
      const centerWorldY = 365;
      const y = Math.round(h / 2 - centerWorldY * scale + 12);
      const x = Math.round(68 - worldStartX * scale);
      return { x, y, scale };
    },
    []
  );

  const hasMountedRef = useRef(false);
  useEffect(() => {
    const el = containerRef.current;
    const h = el?.clientHeight || window.innerHeight;
    const target = computeRibbonCamera(h, 0);
    setActiveJump(layout.jumpTargets[0]?.id ?? "all");
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      applyCamera(target, true);
    } else {
      animateCameraTo(target, 560);
    }
  }, [sortMode, timeDir, computeRibbonCamera, layout.jumpTargets, applyCamera, animateCameraTo]);

  // Fit entire panoramic ribbon into viewport
  const fitAll = useCallback(() => {
    const el = containerRef.current;
    const w = el?.clientWidth || vpSize.w;
    const h = el?.clientHeight || vpSize.h;
    const b = layout.bounds;
    const padX = 56;
    const padY = 110;
    const scale = clamp(
      Math.min((w - padX * 2) / b.width, (h - padY * 2) / b.height),
      MIN_SCALE,
      0.92
    );
    const cx = b.minX + b.width / 2;
    const cy = b.minY + b.height / 2;
    setActiveJump("all");
    animateCameraTo({ x: w / 2 - cx * scale, y: h / 2 - cy * scale, scale }, 580);
  }, [layout.bounds, vpSize.w, vpSize.h, animateCameraTo]);

  // Glide smoothly horizontally to the start of a cluster/zone at comfortable 2-row reading scale
  const flyToTarget = useCallback(
    (target: JumpTarget) => {
      const el = containerRef.current;
      const h = el?.clientHeight || vpSize.h;
      const cam = computeRibbonCamera(h, target.x);
      setActiveJump(target.id);
      animateCameraTo(cam, 640);
    },
    [vpSize.h, computeRibbonCamera, animateCameraTo]
  );

  const zoomBy = useCallback(
    (factor: number) => {
      const el = containerRef.current;
      const w = el?.clientWidth || vpSize.w;
      const h = el?.clientHeight || vpSize.h;
      const cur = camRef.current;
      const nextScale = clamp(cur.scale * factor, MIN_SCALE, MAX_SCALE);
      const ratio = nextScale / cur.scale;
      const cx = w / 2;
      const cy = h / 2;
      animateCameraTo(
        {
          x: cx - (cx - cur.x) * ratio,
          y: cy - (cy - cur.y) * ratio,
          scale: nextScale,
        },
        240
      );
    },
    [vpSize.w, vpSize.h, animateCameraTo]
  );

  // Horizontal-first wheel scrolling + trackpad 2D pan + pinch/⌘ zoom!
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnim();
      const cur = camRef.current;

      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        const zoomFactor = Math.exp(-e.deltaY * 0.006);
        const nextScale = clamp(cur.scale * zoomFactor, MIN_SCALE, MAX_SCALE);
        const ratio = nextScale / cur.scale;
        applyCamera({
          x: mx - (mx - cur.x) * ratio,
          y: my - (my - cur.y) * ratio,
          scale: nextScale,
        });
        return;
      }

      // If user scrolls vertically (standard mouse wheel or vertical two-finger swipe),
      // map cleanly to smooth horizontal travel along the 2-row panoramic table!
      const isMostlyVertical = Math.abs(e.deltaY) > Math.abs(e.deltaX) * 1.4 && Math.abs(e.deltaX) < 12;
      if (isMostlyVertical && cur.scale <= 1.05) {
        applyCamera({
          x: cur.x - e.deltaY * 1.15,
          y: cur.y,
          scale: cur.scale,
        });
      } else {
        applyCamera({
          x: cur.x - e.deltaX,
          y: cur.y - e.deltaY,
          scale: cur.scale,
        });
      }
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [applyCamera, cancelAnim]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("[data-canvas-ui]")) return;
    if (e.button !== 0) return;

    cancelAnim();
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      vx: 0,
      vy: 0,
      moved: 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;

    const dx = e.clientX - d.lastX;
    const dy = e.clientY - d.lastY;
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    d.moved += Math.hypot(dx, dy);

    if (d.moved > 5 && !isDragging) {
      setIsDragging(true);
      try {
        containerRef.current?.setPointerCapture(e.pointerId);
      } catch {}
    }

    if (d.moved > 5) {
      d.vx = dx * 0.72 + d.vx * 0.28;
      d.vy = dy * 0.72 + d.vy * 0.28;
      const cur = camRef.current;
      applyCamera({ x: cur.x + dx, y: cur.y + dy, scale: cur.scale });
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;
    d.active = false;
    try {
      containerRef.current?.releasePointerCapture(e.pointerId);
    } catch {}

    const wasDrag = d.moved > 6;
    if (wasDrag) {
      window.setTimeout(() => setIsDragging(false), 40);

      let vx = d.vx;
      let vy = d.vy;
      if (Math.hypot(vx, vy) > 1.2) {
        const glide = () => {
          vx *= 0.92;
          vy *= 0.92;
          if (Math.hypot(vx, vy) < 0.35) {
            setCamHud({ ...camRef.current });
            animRafRef.current = null;
            return;
          }
          const cur = camRef.current;
          applyCamera({ x: cur.x + vx, y: cur.y + vy, scale: cur.scale });
          animRafRef.current = requestAnimationFrame(glide);
        };
        animRafRef.current = requestAnimationFrame(glide);
      } else {
        setCamHud({ ...camRef.current });
      }
    } else {
      setIsDragging(false);
    }
  };

  const handleCardSelect = useCallback(
    (photo: PhotoItem, rect: DOMRect | null) => {
      if (dragRef.current.moved > 6) return;
      onSelectPhoto(photo, rect);
    },
    [onSelectPhoto]
  );

  // Panoramic wide minimap matching the 2-row horizontal ribbon
  const MINI_W = 224;
  const MINI_H = 56;
  const miniScale = useMemo(() => {
    const b = layout.bounds;
    return Math.min((MINI_W - 14) / b.width, (MINI_H - 12) / b.height);
  }, [layout.bounds]);

  const handleMinimapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const b = layout.bounds;
    const offsetX = (MINI_W - b.width * miniScale) / 2;
    const worldX = b.minX + (mx - offsetX) / miniScale;
    const cur = camRef.current;
    animateCameraTo(
      {
        x: vpSize.w / 2 - worldX * cur.scale,
        y: cur.y,
        scale: cur.scale,
      },
      380
    );
  };

  const miniViewport = useMemo(() => {
    const b = layout.bounds;
    const offsetX = (MINI_W - b.width * miniScale) / 2;
    const offsetY = (MINI_H - b.height * miniScale) / 2;
    const worldLeft = -camHud.x / camHud.scale;
    const worldTop = -camHud.y / camHud.scale;
    const worldW = vpSize.w / camHud.scale;
    const worldH = vpSize.h / camHud.scale;

    return {
      left: offsetX + (worldLeft - b.minX) * miniScale,
      top: clamp(offsetY + (worldTop - b.minY) * miniScale, 4, MINI_H - 14),
      width: Math.max(12, worldW * miniScale),
      height: clamp(worldH * miniScale, 12, MINI_H - 8),
    };
  }, [layout.bounds, miniScale, camHud, vpSize]);

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      className={`canvas-dots relative w-screen h-screen overflow-hidden select-none touch-none ${
        isDragging ? "cursor-grabbing no-layout-transition" : "cursor-grab"
      }`}
    >
      {/* Transformed Infinite Exhibition Table */}
      <div
        ref={worldRef}
        className="absolute top-0 left-0 origin-top-left will-change-transform"
        style={{
          transform: `translate3d(${camRef.current.x}px, ${camRef.current.y}px, 0) scale(${camRef.current.scale})`,
        }}
      >
        {layout.labels.map((lbl) => (
          <div
            key={lbl.id}
            className="absolute pointer-events-none select-none whitespace-nowrap"
            style={{ transform: `translate3d(${lbl.x}px, ${lbl.y}px, 0)` }}
          >
            <div
              className="font-mono-meta text-[12px] font-medium tracking-[0.16em]"
              style={{ color: "var(--ink)" }}
            >
              {lbl.title}
            </div>
            <div
              className="font-mono-meta text-[10.5px] mt-1 tracking-[0.04em]"
              style={{ color: "var(--ink-muted)" }}
            >
              {lbl.subtitle}
            </div>
          </div>
        ))}

        {layout.cards.map((card) => (
          <CanvasPrintCard
            key={card.photo.id}
            card={card}
            isInteracting={isDragging}
            onSelect={handleCardSelect}
          />
        ))}
      </div>

      {/* Bottom Floating Navigation Dock */}
      <div
        data-canvas-ui
        className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 rounded-full px-2 py-1.5 backdrop-blur-md shadow-xl max-w-[92vw] overflow-x-auto"
        style={{
          backgroundColor: "var(--dock-bg)",
          color: "var(--dock-ink)",
        }}
      >
        {layout.jumpTargets.slice(0, 5).map((t) => {
          const active = activeJump === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => flyToTarget(t)}
              className="rounded-full px-3 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer"
              style={{
                backgroundColor: active ? "var(--dock-ink)" : "transparent",
                color: active ? "var(--dock-bg)" : "var(--dock-muted)",
              }}
            >
              {t.label}
            </button>
          );
        })}

        <button
          type="button"
          onClick={fitAll}
          className="rounded-full px-3 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer"
          style={{
            backgroundColor: activeJump === "all" ? "var(--dock-ink)" : "transparent",
            color: activeJump === "all" ? "var(--dock-bg)" : "var(--dock-muted)",
          }}
        >
          Fit All
        </button>

        <div className="w-px h-4 mx-1 opacity-20" style={{ backgroundColor: "var(--dock-ink)" }} />

        <button
          type="button"
          onClick={() => zoomBy(0.8)}
          aria-label="Zoom out"
          className="p-1.5 rounded-full opacity-75 hover:opacity-100 cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            const cam = computeRibbonCamera(vpSize.h, 0);
            animateCameraTo({ ...cam, x: camRef.current.x }, 320);
          }}
          className="font-mono-meta text-[11px] px-1.5 min-w-[44px] text-center opacity-90 hover:opacity-100 cursor-pointer"
          title="Reset to 2-row reading scale"
        >
          {Math.round(camHud.scale * 100)}%
        </button>
        <button
          type="button"
          onClick={() => zoomBy(1.25)}
          aria-label="Zoom in"
          className="p-1.5 rounded-full opacity-75 hover:opacity-100 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={fitAll}
          aria-label="Fit entire canvas"
          title="Fit entire table"
          className="p-1.5 rounded-full opacity-75 hover:opacity-100 cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Subtle Hint Pill (bottom-left desktop) */}
      <div
        data-canvas-ui
        className="hidden lg:flex fixed bottom-5 left-5 z-20 rounded-full border px-3 py-1.5 backdrop-blur-md font-mono-meta text-[10px] tracking-[0.06em] pointer-events-none"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border)",
          color: "var(--ink-muted)",
        }}
      >
        SCROLL OR DRAG HORIZONTALLY · ⌘+SCROLL TO ZOOM
      </div>

      {/* Panoramic Horizontal Minimap (bottom-right desktop) */}
      <div
        data-canvas-ui
        onClick={handleMinimapClick}
        title="Click to jump along the table"
        className="hidden md:block fixed bottom-5 right-5 z-30 rounded-xl border backdrop-blur-md shadow-lg overflow-hidden cursor-crosshair"
        style={{
          width: MINI_W,
          height: MINI_H,
          backgroundColor: "var(--surface)",
          borderColor: "var(--border)",
        }}
      >
        {layout.cards.map((c) => {
          const b = layout.bounds;
          const ox = (MINI_W - b.width * miniScale) / 2;
          const oy = (MINI_H - b.height * miniScale) / 2;
          return (
            <span
              key={c.photo.id}
              className="absolute block rounded-[1px]"
              style={{
                left: ox + (c.x - b.minX) * miniScale,
                top: oy + (c.y - b.minY) * miniScale,
                width: Math.max(2, c.w * miniScale),
                height: Math.max(3, c.h * miniScale),
                backgroundColor: c.photo.color.hex,
                opacity: 0.85,
              }}
            />
          );
        })}
        <div
          className="absolute rounded-[3px] border-[1.5px] pointer-events-none"
          style={{
            left: miniViewport.left,
            top: miniViewport.top,
            width: miniViewport.width,
            height: miniViewport.height,
            borderColor: "var(--ink)",
            backgroundColor: "rgba(128,128,128,0.1)",
          }}
        />
      </div>
    </div>
  );
}
