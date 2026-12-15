export type RegionSlug = "kanto" | "kansai" | "korea";

export interface PhotoItem {
  id: string;
  /** Display plate number (001, 002, ...) assigned chronologically */
  plate: string;
  width: number;
  height: number;
  aspect: number;
  thumb: string;
  full: string;
  live: string | null;
  blurDataURL: string;
  capturedAt: string; // ISO string
  dateLabel: string; // YYYY.MM.DD
  yearMonth: string; // YYYY.MM
  region: RegionSlug;
  regionLabel: string; // Kanto | Kansai | Korea
  place: string; // e.g. "Hakone, Kanto" | "Kyoto, Kansai"
  camera: string | null;
  focalLength: string | null; // e.g. "24mm"
  aperture: string | null; // e.g. "f/1.8"
  iso: number | null;
  lat: number | null;
  lon: number | null;
  color: {
    hex: string;
    hue: number; // 0..360
    saturation: number; // 0..1
    luminance: number; // 0..1
    isNight: boolean;
    /** Continuous perceptual sort key for smooth spectrum ordering */
    spectrumKey: number;
  };
}
