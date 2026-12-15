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
  onSelectPhoto: (photo: PhotoItem) => void;
}

interface Camera {
  x: number; // world translation X in screen px
  y: number; // world translation Y in screen px
  scale: number;
}

const MIN_SCALE = 0.16;
const MAX_SCALE = 1.95;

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
  onSelect: (p: PhotoItem) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const [playLive, setPlayLive] = useState(false);
  const dwellRef = useRef<number | null>(null);
  const { photo, x, y, w, h, rotate } = card;

  useEffect(() => {
    return () => {
      if (dwellRef.current) window.clearTimeout(dwellRef.current);
    };
  }, []);

  const handleEnter = () => {
    setHovered(true);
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

  const imgH = h - 34;

  return (
    <button
      type="button"
      data-photo-card={photo.id}
      onClick={() => onSelect(photo)}
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
      className="canvas-card absolute top-0 left-0 p-[7px] pb-[27px] text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
      style={{
        width: w,
        height: h,
        transform: `translate3d(${x}px, ${y}px, 0) rotate(${hovered ? 0 : rotate}deg) scale(${hovered ? 1.035 : 1})`,
        zIndex: hovered ? 20 : 1,
      }}
      aria-label={`${photo.place} (${photo.dateLabel})`}
    >
      <div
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
        className="absolute bottom-[7px] left-[9px] right-[9px] flex items-center justify-between font-mono-meta text-[9.5px] leading-none"
        style={{ color: "var(--ink-muted)" }}
      >
        <span className="truncate max-w-[146px]">{photo.place.split(",")[0]}</span>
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

  // Camera state kept in ref for 60fps transforms + throttled React state for minimap & zoom readout
  const camRef = useRef<Camera>({ x: 96, y: 120, scale: 0.72 });
  const [camHud, setCamHud] = useState<Camera>({ x: 96, y: 120, scale: 0.72 });
  const [vpSize, setVpSize] = useState({ w: 1440, h: 900 });
  const [isDragging, setIsDragging] = useState(false);
  const [activeJump, setActiveJump] = useState<string>("all");

  // Pointer & momentum refs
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

  // Measure viewport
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

  // Compute comfortable initial camera whenever sortMode or timeDir changes
  const computeInitialCamera = useCallback(
    (w: number): Camera => {
      // Focus on top-left of the primary cluster at a crisp, readable scale (~0.76)
      // so the first screen immediately feels rich and editorial, not tiny dots.
      const scale = clamp(w >= 1280 ? 0.76 : 0.62, MIN_SCALE, 1);
      const startX = 64 - layout.bounds.minX * scale - 140 * scale;
      const startY = 128 - layout.bounds.minY * scale - 90 * scale;
      return { x: startX, y: startY, scale };
    },
    [layout.bounds.minX, layout.bounds.minY]
  );

  const hasMountedRef = useRef(false);
  useEffect(() => {
    const el = containerRef.current;
    const w = el?.clientWidth || window.innerWidth;
    const target = computeInitialCamera(w);
    setActiveJump("all");
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      applyCamera(target, true);
    } else {
      animateCameraTo(target, 560);
    }
  }, [sortMode, timeDir, computeInitialCamera, applyCamera, animateCameraTo]);

  // Fit entire layout into viewport
  const fitAll = useCallback(() => {
    const el = containerRef.current;
    const w = el?.clientWidth || vpSize.w;
    const h = el?.clientHeight || vpSize.h;
    const b = layout.bounds;
    const padX = 72;
    const padY = 110;
    const scale = clamp(
      Math.min((w - padX * 2) / b.width, (h - padY * 2) / b.height),
      MIN_SCALE,
      0.95
    );
    const cx = b.minX + b.width / 2;
    const cy = b.minY + b.height / 2;
    setActiveJump("all");
    animateCameraTo({ x: w / 2 - cx * scale, y: h / 2 - cy * scale, scale }, 580);
  }, [layout.bounds, vpSize.w, vpSize.h, animateCameraTo]);

  // Jump to a cluster/zone target
  const flyToTarget = useCallback(
    (target: JumpTarget) => {
      const el = containerRef.current;
      const w = el?.clientWidth || vpSize.w;
      const scale = clamp(Math.min((w - 140) / target.w, 0.84), 0.38, 0.92);
      const tx = w / 2 - (target.x + target.w / 2) * scale;
      const ty = 136 - target.y * scale;
      setActiveJump(target.id);
      animateCameraTo({ x: tx, y: ty, scale }, 600);
    },
    [vpSize.w, animateCameraTo]
  );

  // Zoom around viewport center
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

  // Wheel pan + pinch/ctrl zoom (Mac trackpad native feel!)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnim();
      const cur = camRef.current;

      // Trackpad pinch sets ctrlKey=true, or mouse wheel with alt/meta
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
      } else {
        // Two-finger trackpad pan or wheel pan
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

  // Pointer drag pan + inertial glide
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Ignore clicks on floating controls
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
      // Suppress the synthetic click right after dragging
      window.setTimeout(() => setIsDragging(false), 40);

      // Gentle inertial glide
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
    (photo: PhotoItem) => {
      if (dragRef.current.moved > 6) return;
      onSelectPhoto(photo);
    },
    [onSelectPhoto]
  );

  // Minimap click-to-pan
  const MINI_W = 164;
  const MINI_H = 104;
  const miniScale = useMemo(() => {
    const b = layout.bounds;
    return Math.min((MINI_W - 16) / b.width, (MINI_H - 16) / b.height);
  }, [layout.bounds]);

  const handleMinimapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const b = layout.bounds;
    const offsetX = (MINI_W - b.width * miniScale) / 2;
    const offsetY = (MINI_H - b.height * miniScale) / 2;
    const worldX = b.minX + (mx - offsetX) / miniScale;
    const worldY = b.minY + (my - offsetY) / miniScale;
    const cur = camRef.current;
    animateCameraTo(
      {
        x: vpSize.w / 2 - worldX * cur.scale,
        y: vpSize.h / 2 - worldY * cur.scale,
        scale: cur.scale,
      },
      360
    );
  };

  // Minimap viewport rectangle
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
      top: offsetY + (worldTop - b.minY) * miniScale,
      width: Math.max(12, worldW * miniScale),
      height: Math.max(10, worldH * miniScale),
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
      {/* Transformed Infinite Exhibition Plane */}
      <div
        ref={worldRef}
        className="absolute top-0 left-0 origin-top-left will-change-transform"
        style={{
          transform: `translate3d(${camRef.current.x}px, ${camRef.current.y}px, 0) scale(${camRef.current.scale})`,
        }}
      >
        {/* Spatial Cluster / Axis Labels */}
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

        {/* Physical Print Cards */}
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
            const cur = camRef.current;
            const w = vpSize.w;
            const h = vpSize.h;
            const ratio = 1 / cur.scale;
            animateCameraTo({
              x: w / 2 - (w / 2 - cur.x) * ratio,
              y: h / 2 - (h / 2 - cur.y) * ratio,
              scale: 1,
            });
          }}
          className="font-mono-meta text-[11px] px-1.5 min-w-[44px] text-center opacity-90 hover:opacity-100 cursor-pointer"
          title="Reset zoom to 100%"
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
        DRAG TO PAN · PINCH OR ⌘+SCROLL TO ZOOM
      </div>

      {/* Interactive Minimap (bottom-right desktop) */}
      <div
        data-canvas-ui
        onClick={handleMinimapClick}
        title="Click to jump on the light table"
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
                width: Math.max(2.5, c.w * miniScale),
                height: Math.max(3, c.h * miniScale),
                backgroundColor: c.photo.color.hex,
                opacity: 0.78,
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
            backgroundColor: "rgba(128,128,128,0.08)",
          }}
        />
      </div>
    </div>
  );
}
