#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import exifr from "exifr";
import sharp from "sharp";

const execFileAsync = promisify(execFile);

const ROOT = process.cwd();
const SRC_DIR = process.argv[2] || "/Users/sungjh/Downloads/pic";
const EXCLUDED_PATH = path.join(ROOT, "content", "excluded.json");
const OUT_MEDIA = path.join(ROOT, "public", "photos");
const OUT_MANIFEST = path.join(ROOT, "src", "data", "photos.generated.ts");
const TMP_DIR = path.join(os.tmpdir(), "vluu-ingest-tmp");
const FORCE = process.argv.includes("--force");

fs.mkdirSync(OUT_MEDIA, { recursive: true });
fs.mkdirSync(path.dirname(OUT_MANIFEST), { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

const excludedData = fs.existsSync(EXCLUDED_PATH)
  ? JSON.parse(fs.readFileSync(EXCLUDED_PATH, "utf8")).excluded || {}
  : {};

function slugifyId(raw) {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function discoverSources(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  const items = [];
  for (const ent of entries) {
    if (ent.name.startsWith(".")) continue;
    if (excludedData[ent.name]) continue;

    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      const files = fs.readdirSync(full);
      const imgs = files.filter((f) => /\.(heic|jpe?g|png|webp)$/i.test(f));
      if (imgs.length === 0) continue;
      const editedImgs = imgs.filter((f) => /_e/i.test(f)).sort();
      const chosenImg = path.join(full, editedImgs[0] || imgs.sort()[0]);

      const movs = files.filter((f) => /\.mov$/i.test(f));
      const editedMovs = movs.filter((f) => /_e/i.test(f)).sort();
      const chosenMov = movs.length > 0 ? path.join(full, editedMovs[0] || movs.sort()[0]) : null;

      items.push({ rawName: ent.name, id: slugifyId(ent.name), imgPath: chosenImg, movPath: chosenMov });
    } else if (/\.(heic|jpe?g|png|webp)$/i.test(ent.name)) {
      const base = path.parse(ent.name).name;
      if (excludedData[base]) continue;
      items.push({ rawName: base, id: slugifyId(base), imgPath: full, movPath: null });
    }
  }
  return items;
}

function classifyLocation(lat, lon, dateStr) {
  if (typeof lat === "number" && typeof lon === "number") {
    // Korea
    if (lon < 130.5) {
      if (lat >= 37.6 && lon <= 126.6) return { region: "korea", regionLabel: "Korea", place: "Ganghwa, Korea" };
      if (lat >= 37.3 && lat <= 37.56 && lon >= 126.55 && lon <= 126.78) {
        return { region: "korea", regionLabel: "Korea", place: "Songdo, Incheon" };
      }
      return { region: "korea", regionLabel: "Korea", place: "Seoul, Korea" };
    }
    // Kansai
    if (lon < 137.0) {
      if (lat >= 34.9) return { region: "kansai", regionLabel: "Kansai", place: "Kyoto, Kansai" };
      return { region: "kansai", regionLabel: "Kansai", place: "Osaka, Kansai" };
    }
    // Kanto sub-areas
    if (lon <= 139.25 && lat <= 35.38) return { region: "kanto", regionLabel: "Kanto", place: "Hakone, Kanto" };
    if (lat <= 35.5 && lon >= 139.55 && lon <= 139.72) return { region: "kanto", regionLabel: "Kanto", place: "Yokohama, Kanto" };
    // Tokyo neighborhoods
    if (lat >= 35.702 && lat <= 35.722 && lon >= 139.788 && lon <= 139.822) {
      return { region: "kanto", regionLabel: "Kanto", place: "Asakusa · Sumida, Tokyo" };
    }
    if (lat >= 35.68 && lat <= 35.705 && lon >= 139.685 && lon <= 139.718) {
      return { region: "kanto", regionLabel: "Kanto", place: "Shinjuku, Tokyo" };
    }
    if (lat >= 35.652 && lat <= 35.678 && lon >= 139.688 && lon <= 139.715) {
      return { region: "kanto", regionLabel: "Kanto", place: "Shibuya, Tokyo" };
    }
    if (lat >= 35.655 && lat <= 35.672 && lon >= 139.72 && lon <= 139.742) {
      return { region: "kanto", regionLabel: "Kanto", place: "Roppongi, Tokyo" };
    }
    if (lat >= 35.655 && lat <= 35.67 && lon >= 139.658 && lon <= 139.678) {
      return { region: "kanto", regionLabel: "Kanto", place: "Shimokitazawa, Tokyo" };
    }
    if (lat >= 35.615 && lat <= 35.645 && lon >= 139.76 && lon <= 139.8) {
      return { region: "kanto", regionLabel: "Kanto", place: "Odaiba, Tokyo" };
    }
    if (lat >= 35.675 && lat <= 35.695 && lon >= 139.79 && lon <= 139.815) {
      return { region: "kanto", regionLabel: "Kanto", place: "Kiyosumi, Tokyo" };
    }
    return { region: "kanto", regionLabel: "Kanto", place: "Tokyo, Kanto" };
  }

  // Date fallback if GPS missing
  if (dateStr.startsWith("2025-01")) return { region: "kanto", regionLabel: "Kanto", place: "Tokyo, Kanto" };
  if (dateStr.startsWith("2023-12")) return { region: "kansai", regionLabel: "Kansai", place: "Kyoto, Kansai" };
  return { region: "korea", regionLabel: "Korea", place: "Korea" };
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h *= 60;
  }
  return { h, s, l };
}

function hslToHex(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

async function extractColorProfile(jpegPath) {
  const { data } = await sharp(jpegPath)
    .resize(48, 48, { fit: "inside" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  let sumLum = 0;
  let sumSat = 0;
  let count = 0;
  let sinSum = 0;
  let cosSum = 0;
  let weightSum = 0;
  let darkPixels = 0;

  for (let i = 0; i < data.length; i += 3) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const { h, s, l } = rgbToHsl(r, g, b);
    sumLum += l;
    sumSat += s;
    count++;
    if (l < 0.22) darkPixels++;

    // Weight vivid non-black/non-white pixels strongly for true dominant hue
    const midWeight = 1 - Math.abs(l - 0.52) * 1.4;
    const w = Math.max(0, midWeight) * Math.pow(s, 1.5);
    if (w > 0.01) {
      const rad = (h * Math.PI) / 180;
      sinSum += Math.sin(rad) * w;
      cosSum += Math.cos(rad) * w;
      weightSum += w;
    }
  }

  const luminance = +(sumLum / count).toFixed(3);
  const saturation = +(sumSat / count).toFixed(3);
  const darkRatio = darkPixels / count;
  const isNight = luminance < 0.3 || darkRatio > 0.56;

  let hue = 210;
  if (weightSum > 0.001) {
    hue = (Math.atan2(sinSum, cosSum) * 180) / Math.PI;
    if (hue < 0) hue += 360;
  }
  hue = Math.round(hue);

  // Perceptual spectrum key:
  // 0..360: Vivid daylight starting from Deep Cobalt Blue (215°) -> Cyan -> Green -> Warm Amber -> Vermilion Red -> Magenta
  // 360..460: Low-saturation daylight / minimal stone & concrete (sorted light -> dark)
  // 460..600: Night / Darkroom frames (sorted by glow warmth -> deep night)
  let spectrumKey;
  if (isNight) {
    spectrumKey = 460 + (1 - luminance) * 100 + ((hue + 180) % 360) * 0.1;
  } else if (saturation < 0.14) {
    spectrumKey = 360 + (1 - luminance) * 90;
  } else {
    // Rotate hue wheel so cobalt blue skies (205°-225°) open cleanly at 0
    const shifted = (hue - 205 + 360) % 360;
    spectrumKey = shifted;
  }

  const displaySat = Math.min(0.85, Math.max(0.18, saturation * 1.8));
  const displayLum = Math.min(0.62, Math.max(0.24, luminance));
  const hex = hslToHex(hue, displaySat, displayLum);

  return {
    hex,
    hue,
    saturation,
    luminance,
    isNight,
    spectrumKey: +spectrumKey.toFixed(2),
  };
}

async function decodeToJpeg(imgPath, id) {
  const out = path.join(TMP_DIR, `${id}.jpg`);
  if (/\.heic$/i.test(imgPath)) {
    await execFileAsync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "95", imgPath, "--out", out]);
    return out;
  }
  return imgPath;
}

async function encodeLiveVideo(movPath, outMp4) {
  if (!FORCE && fs.existsSync(outMp4)) return true;
  try {
    await execFileAsync("ffmpeg", [
      "-y",
      "-i", movPath,
      "-an",
      "-vf", "scale='min(720,iw)':'min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      "-c:v", "libx264",
      "-preset", "fast",
      "-crf", "27",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      outMp4,
    ]);
    return true;
  } catch (err) {
    console.warn(`[warn] ffmpeg failed for ${movPath}:`, err.message);
    return false;
  }
}

async function processItem(item) {
  const outDir = path.join(OUT_MEDIA, item.id);
  fs.mkdirSync(outDir, { recursive: true });

  const thumbPath = path.join(outDir, "thumb.webp");
  const fullPath = path.join(outDir, "full.webp");
  const livePath = path.join(outDir, "live.mp4");

  const exif = (await exifr.parse(item.imgPath, { gps: true, tiff: true, exif: true }).catch(() => null)) || {};
  const decoded = await decodeToJpeg(item.imgPath, item.id);

  // Rotate according to EXIF orientation automatically
  const meta = await sharp(decoded).rotate().metadata();
  const width = meta.width || 1200;
  const height = meta.height || 1600;

  if (FORCE || !fs.existsSync(thumbPath)) {
    await sharp(decoded)
      .rotate()
      .resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(thumbPath);
  }

  if (FORCE || !fs.existsSync(fullPath)) {
    await sharp(decoded)
      .rotate()
      .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 86 })
      .toFile(fullPath);
  }

  const blurBuf = await sharp(decoded)
    .rotate()
    .resize({ width: 16, height: 16, fit: "inside" })
    .webp({ quality: 40 })
    .toBuffer();
  const blurDataURL = `data:image/webp;base64,${blurBuf.toString("base64")}`;

  const color = await extractColorProfile(thumbPath);

  let hasLive = false;
  if (item.movPath) {
    hasLive = await encodeLiveVideo(item.movPath, livePath);
  }

  const rawDate = exif.DateTimeOriginal || exif.CreateDate || fs.statSync(item.imgPath).mtime;
  const dt = rawDate instanceof Date ? rawDate : new Date(rawDate);
  const isoDate = Number.isNaN(dt.getTime()) ? "2025-01-01T00:00:00.000Z" : dt.toISOString();
  const yyyy = isoDate.slice(0, 4);
  const mm = isoDate.slice(5, 7);
  const dd = isoDate.slice(8, 10);

  const lat = typeof exif.latitude === "number" ? +exif.latitude.toFixed(5) : null;
  const lon = typeof exif.longitude === "number" ? +exif.longitude.toFixed(5) : null;
  const loc = classifyLocation(lat, lon, isoDate);

  const focal35 = exif.FocalLengthIn35mmFormat || (exif.FocalLength ? Math.round(exif.FocalLength * 3.5) : null);
  const aperture = exif.FNumber ? `f/${Number(exif.FNumber).toFixed(1).replace(/\.0$/, "")}` : null;
  const camera = exif.Model ? String(exif.Model).trim() : null;

  return {
    id: item.id,
    plate: "000",
    width,
    height,
    aspect: +(width / height).toFixed(4),
    thumb: `/photos/${item.id}/thumb.webp`,
    full: `/photos/${item.id}/full.webp`,
    live: hasLive ? `/photos/${item.id}/live.mp4` : null,
    blurDataURL,
    capturedAt: isoDate,
    dateLabel: `${yyyy}.${mm}.${dd}`,
    yearMonth: `${yyyy}.${mm}`,
    region: loc.region,
    regionLabel: loc.regionLabel,
    place: loc.place,
    camera,
    focalLength: focal35 ? `${Math.round(focal35)}mm` : null,
    aperture,
    iso: exif.ISO ? Number(exif.ISO) : null,
    lat,
    lon,
    color,
  };
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let next = 0;
  let done = 0;
  async function worker() {
    while (next < items.length) {
      const idx = next++;
      results[idx] = await fn(items[idx]);
      done++;
      if (done % 20 === 0 || done === items.length) {
        console.log(`[ingest] ${done}/${items.length}`);
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
  return results;
}

async function main() {
  console.log(`[ingest] scanning ${SRC_DIR} ...`);
  const items = discoverSources(SRC_DIR);
  console.log(`[ingest] found ${items.length} unique photos (excluded ${Object.keys(excludedData).length} duplicates)`);

  const records = await runPool(items, 5, processItem);

  // Sort chronologically newest-first for default ordering, assign plate numbers oldest -> newest
  const byOldest = [...records].sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
  byOldest.forEach((rec, i) => {
    rec.plate = String(i + 1).padStart(3, "0");
  });

  const sortedNewest = [...byOldest].reverse();

  const tsContent = `// Auto-generated by scripts/ingest.mjs — do not edit manually.
import type { PhotoItem } from "@/types/photo";

export const PHOTOS: readonly PhotoItem[] = ${JSON.stringify(sortedNewest, null, 2)} as const;
`;
  fs.writeFileSync(OUT_MANIFEST, tsContent, "utf8");

  // Clean up tmp dir
  fs.rmSync(TMP_DIR, { recursive: true, force: true });

  const liveCount = sortedNewest.filter((r) => r.live).length;
  const byRegion = sortedNewest.reduce((acc, r) => {
    acc[r.regionLabel] = (acc[r.regionLabel] || 0) + 1;
    return acc;
  }, {});
  console.log(`[ingest] DONE: ${sortedNewest.length} photos, ${liveCount} live clips, regions=`, byRegion);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
