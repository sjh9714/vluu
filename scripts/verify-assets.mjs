#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const manifestText = fs.readFileSync(path.join(ROOT, "src/data/photos.generated.ts"), "utf8");
const match = manifestText.match(/=\s*(\[[\s\S]*\])\s*as const;/);
if (!match) {
  console.error("Could not parse photos.generated.ts");
  process.exit(1);
}
const photos = JSON.parse(match[1]);

let missing = 0;
let totalBytes = 0;
for (const p of photos) {
  for (const field of ["thumb", "full", "live"]) {
    const rel = p[field];
    if (!rel) continue;
    const abs = path.join(ROOT, "public", rel);
    if (!fs.existsSync(abs)) {
      console.error(`MISSING: ${p.id} -> ${rel}`);
      missing++;
    } else {
      totalBytes += fs.statSync(abs).size;
    }
  }
}

console.log(`Verified ${photos.length} photos (${photos.filter((p) => p.live).length} live). Missing: ${missing}. Total media size: ${(totalBytes / (1024 * 1024)).toFixed(1)} MB`);
if (missing > 0) process.exit(1);
