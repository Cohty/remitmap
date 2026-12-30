import { geoEquirectangular, geoPath, type GeoProjection } from "d3-geo";

export type CountryFeature = GeoJSON.Feature<GeoJSON.Geometry, { name: string; known?: boolean; iso2?: string }>;

export type LandSample = {
  lon: number;
  lat: number;
  name: string;
};

export type FlatDot = {
  x: number;
  y: number;
  name: string;
};

const MASK_W = 720;
const MASK_H = 360;

export type LandMask = {
  width: number;
  height: number;
  land: Uint8Array;
  names: string[];
};

function packIndex(index: number) {
  const value = index + 1;
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255] as const;
}

function unpackIndex(r: number, g: number, b: number) {
  return ((r << 16) | (g << 8) | b) - 1;
}

export function buildLandMask(features: CountryFeature[]): LandMask {
  const canvas = document.createElement("canvas");
  canvas.width = MASK_W;
  canvas.height = MASK_H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const land = new Uint8Array(MASK_W * MASK_H);
  const names = Array.from({ length: MASK_W * MASK_H }, () => "");
  if (!ctx) return { width: MASK_W, height: MASK_H, land, names };

  const projection = geoEquirectangular().fitExtent(
    [
      [0, 0],
      [MASK_W, MASK_H],
    ],
    { type: "Sphere" },
  );
  const path = geoPath(projection, ctx);
  features.forEach((feature, index) => {
    const [r, g, b] = packIndex(index);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    path(feature);
    ctx.fill();
  });
  const image = ctx.getImageData(0, 0, MASK_W, MASK_H).data;
  for (let i = 0, p = 0; i < land.length; i += 1, p += 4) {
    if (image[p + 3] < 20) continue;
    const index = unpackIndex(image[p], image[p + 1], image[p + 2]);
    if (index < 0 || index >= features.length) continue;
    land[i] = 1;
    names[i] = features[index].properties?.name || "";
  }
  return { width: MASK_W, height: MASK_H, land, names };
}

function maskIndex(mask: LandMask, lon: number, lat: number) {
  const x = Math.max(0, Math.min(mask.width - 1, Math.round(((lon + 180) / 360) * (mask.width - 1))));
  const y = Math.max(0, Math.min(mask.height - 1, Math.round(((90 - lat) / 180) * (mask.height - 1))));
  return y * mask.width + x;
}

export function countryAt(mask: LandMask, lon: number, lat: number) {
  return mask.names[maskIndex(mask, lon, lat)] || "";
}

export function sampleLandGrid(mask: LandMask, stepDeg: number): LandSample[] {
  const samples: LandSample[] = [];
  for (let lat = -84; lat <= 84; lat += stepDeg) {
    const lonStep = stepDeg / Math.max(0.35, Math.cos((lat * Math.PI) / 180));
    for (let lon = -180; lon < 180; lon += lonStep) {
      const name = countryAt(mask, lon, lat);
      if (name) samples.push({ lon, lat, name });
    }
  }
  return samples;
}

export function buildFlatDots(
  features: CountryFeature[],
  projection: GeoProjection,
  width: number,
  height: number,
  step: number,
): FlatDot[] {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];
  const path = geoPath(projection, ctx);
  features.forEach((feature, index) => {
    const [r, g, b] = packIndex(index);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    path(feature);
    ctx.fill();
  });
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const dots: FlatDot[] = [];
  for (let y = step * 0.55; y < height; y += step) {
    for (let x = step * 0.55; x < width; x += step) {
      const px = Math.max(0, Math.min(canvas.width - 1, Math.round(x)));
      const py = Math.max(0, Math.min(canvas.height - 1, Math.round(y)));
      const i = (py * canvas.width + px) * 4;
      if (pixels[i + 3] < 20) continue;
      const index = unpackIndex(pixels[i], pixels[i + 1], pixels[i + 2]);
      const name = features[index]?.properties?.name || "";
      if (name) dots.push({ x, y, name });
    }
  }
  return dots;
}

export function drawFlatDots(
  ctx: CanvasRenderingContext2D,
  dots: FlatDot[],
  highlight: Set<string>,
  regionOf: (name: string) => string,
  activeRegion: string,
  dim: number,
  radius: number,
) {
  for (const dot of dots) {
    const inRegion = !activeRegion || regionOf(dot.name) === activeRegion;
    const on = highlight.has(dot.name);
    const alpha = inRegion ? (on ? 0.98 : 0.82) : 0.82 * (1 - dim * 0.72);
    const size = on ? radius * 2.3 : radius * 2;
    ctx.fillStyle = on ? `rgba(16, 185, 129, ${alpha})` : `rgba(164, 172, 166, ${alpha})`;
    ctx.fillRect(dot.x - size / 2, dot.y - size / 2, size, size);
  }
}

export function drawGlobeDots(
  ctx: CanvasRenderingContext2D,
  samples: LandSample[],
  projection: GeoProjection,
  visible: (point: [number, number]) => boolean,
  highlight: Set<string>,
  regionOf: (name: string) => string,
  activeRegion: string,
  dim: number,
) {
  for (const sample of samples) {
    const point: [number, number] = [sample.lon, sample.lat];
    if (!visible(point)) continue;
    const xy = projection(point);
    if (!xy) continue;
    const inRegion = !activeRegion || regionOf(sample.name) === activeRegion;
    const on = highlight.has(sample.name);
    const alpha = inRegion ? (on ? 0.98 : 0.84) : 0.84 * (1 - dim * 0.74);
    const size = on ? 2.6 : 2.1;
    ctx.fillStyle = on ? `rgba(16, 185, 129, ${alpha})` : `rgba(164, 172, 166, ${alpha})`;
    ctx.fillRect(xy[0] - size / 2, xy[1] - size / 2, size, size);
  }
}
