import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
// Astro already installs sharp for image processing; this script uses it to rasterize favicon.svg.
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SVG = path.join(ROOT, "public", "favicon.svg");
const BRAND = "#0B3D2E";

async function rasterize(size, outPath, { flatten = false } = {}) {
  let pipeline = sharp(SVG, { density: Math.max(72, Math.round((72 * size) / 32)) }).resize(size, size);
  if (flatten) pipeline = pipeline.flatten({ background: BRAND });
  await pipeline.png().toFile(outPath);
}

function pngToIco(pngPath, icoPath) {
  const png = fs.readFileSync(pngPath);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry[0] = 32;
  entry[1] = 32;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(22, 12);
  fs.writeFileSync(icoPath, Buffer.concat([header, entry, png]));
}

const iconsDir = path.join(ROOT, "public", "icons");
fs.mkdirSync(iconsDir, { recursive: true });

await rasterize(192, path.join(iconsDir, "icon-192.png"));
await rasterize(512, path.join(iconsDir, "icon-512.png"));
await rasterize(180, path.join(ROOT, "public", "apple-touch-icon.png"), { flatten: true });

const faviconPng = path.join(ROOT, "public", "favicon-32.png");
await rasterize(32, faviconPng);
pngToIco(faviconPng, path.join(ROOT, "public", "favicon.ico"));
fs.unlinkSync(faviconPng);

console.log("Wrote PWA, Apple touch, and favicon icons from public/favicon.svg");
