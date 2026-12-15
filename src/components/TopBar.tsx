"use client";

import { ArrowDown, ArrowUp, Grid2x2, LayoutDashboard, Moon, Sun } from "lucide-react";
import type { SortMode, TimeDirection, ViewMode } from "@/lib/sort-and-layout";

interface TopBarProps {
  totalCount: number;
  viewMode: ViewMode;
  sortMode: SortMode;
  timeDir: TimeDirection;
  theme: "light" | "dark";
  onResetHome: () => void;
  onViewChange: (mode: ViewMode) => void;
  onSortChange: (mode: SortMode) => void;
  onToggleTimeDir: () => void;
  onToggleTheme: () => void;
}

const SORT_ITEMS: { id: SortMode; label: string }[] = [
  { id: "place", label: "Place" },
  { id: "color", label: "Color" },
  { id: "time", label: "Time" },
];

export function TopBar({
  totalCount,
  viewMode,
  sortMode,
  timeDir,
  theme,
  onResetHome,
  onViewChange,
  onSortChange,
  onToggleTimeDir,
  onToggleTheme,
}: TopBarProps) {
  const isCanvas = viewMode === "canvas";

  return (
    <header
      className={
        isCanvas
          ? "fixed top-0 left-0 right-0 z-30 pointer-events-none px-3 sm:px-6 pt-3 sm:pt-4 pb-2"
          : "sticky top-0 z-30 border-b backdrop-blur-md px-3 sm:px-6 h-14 flex items-center"
      }
      style={
        isCanvas
          ? undefined
          : {
              backgroundColor: "var(--surface)",
              borderColor: "var(--border)",
            }
      }
    >
      <div className="w-full flex items-center justify-between gap-1.5 sm:gap-4">
        {/* Brand (click resets to start / top) */}
        <button
          type="button"
          onClick={onResetHome}
          title="Back to start"
          className={
            isCanvas
              ? "pointer-events-auto shrink-0 flex items-center gap-2 rounded-full border px-3 sm:px-4 py-1.5 sm:py-2 backdrop-blur-md shadow-sm cursor-pointer transition-opacity hover:opacity-80"
              : "shrink-0 flex items-center gap-2 cursor-pointer transition-opacity hover:opacity-80"
          }
          style={
            isCanvas
              ? { backgroundColor: "var(--surface)", borderColor: "var(--border)" }
              : undefined
          }
        >
          <span className="text-[12.5px] sm:text-[13px] font-semibold tracking-[0.16em] sm:tracking-[0.18em] uppercase" style={{ color: "var(--ink)" }}>
            VLUU
          </span>
          <span
            className={`font-mono-meta text-[11px] ${isCanvas ? "hidden sm:inline" : "inline"}`}
            style={{ color: "var(--ink-subtle)" }}
          >
            {totalCount}
          </span>
        </button>

        {/* Center/Right Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 min-w-0">
          {/* Sort Selector */}
          <div
            role="group"
            aria-label="Sort photos"
            className="flex items-center rounded-full border p-0.5 backdrop-blur-md shadow-sm"
            style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
          >
            {SORT_ITEMS.map((item) => {
              const active = sortMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === "time" && active) {
                      onToggleTimeDir();
                    } else {
                      onSortChange(item.id);
                    }
                  }}
                  className="flex items-center gap-0.5 sm:gap-1 rounded-full px-2 sm:px-3 py-1.5 text-[11.5px] sm:text-[12px] font-medium transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? "var(--ink)" : "transparent",
                    color: active ? "var(--surface-solid)" : "var(--ink-muted)",
                  }}
                  aria-pressed={active}
                  title={
                    item.id === "time"
                      ? active
                        ? timeDir === "desc"
                          ? "Newest first (click to reverse)"
                          : "Oldest first (click to reverse)"
                        : "Sort by time"
                      : `Sort by ${item.label.toLowerCase()}`
                  }
                >
                  <span>{item.label}</span>
                  {item.id === "time" && active && (
                    timeDir === "desc" ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />
                  )}
                </button>
              );
            })}
          </div>

          {/* View Mode Toggle: Canvas (C) <-> Grid (D) */}
          <div
            role="group"
            aria-label="View mode"
            className="flex items-center rounded-full border p-0.5 backdrop-blur-md shadow-sm shrink-0"
            style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
          >
            <button
              type="button"
              onClick={() => onViewChange("canvas")}
              aria-pressed={viewMode === "canvas"}
              className="flex items-center gap-1.5 rounded-full px-2 sm:px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer"
              style={{
                backgroundColor: viewMode === "canvas" ? "var(--ink)" : "transparent",
                color: viewMode === "canvas" ? "var(--surface-solid)" : "var(--ink-muted)",
              }}
              title="Spatial Canvas (V)"
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Canvas</span>
            </button>
            <button
              type="button"
              onClick={() => onViewChange("grid")}
              aria-pressed={viewMode === "grid"}
              className="flex items-center gap-1.5 rounded-full px-2 sm:px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer"
              style={{
                backgroundColor: viewMode === "grid" ? "var(--ink)" : "transparent",
                color: viewMode === "grid" ? "var(--surface-solid)" : "var(--ink-muted)",
              }}
              title="Photostream Grid (V)"
            >
              <Grid2x2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Grid</span>
            </button>
          </div>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
            title={theme === "light" ? "Darkroom mode" : "Studio light mode"}
            className="shrink-0 flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full border backdrop-blur-md shadow-sm transition-colors cursor-pointer"
            style={{
              backgroundColor: "var(--surface)",
              borderColor: "var(--border)",
              color: "var(--ink)",
            }}
          >
            {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </header>
  );
}
