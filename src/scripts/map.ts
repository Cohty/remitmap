import {
  geoDistance,
  geoInterpolate,
  geoNaturalEarth1,
  geoOrthographic,
  geoPath,
  type GeoProjection,
} from "d3-geo";
import { easeInOutCubic, prefersReducedMotion, shortestLonDelta } from "../lib/motion";
import { regionDef, regionForIso, type RegionId } from "../lib/regions";
import {
  buildFlatDots,
  buildLandMask,
  countryAt,
  drawFlatDots,
  drawGlobeDots,
  sampleLandGrid,
  type CountryFeature,
  type FlatDot,
  type LandMask,
  type LandSample,
} from "./dots";

export type Corridor = {
  id: string;
  from: string;
  to: string;
};

export type Cluster = {
  name: string;
  iso2: string;
  value: number;
  region: RegionId;
};

type Stage = {
  wrap: HTMLElement;
  canvas: HTMLCanvasElement;
  flat: SVGSVGElement;
  globe: SVGSVGElement;
  pins: HTMLElement;
  detail: HTMLElement | null;
  pill: HTMLElement | null;
  featuredOnly: boolean;
  flatDots: FlatDot[];
  flatKey: string;
};

function greatCircle(a: [number, number], b: [number, number]) {
  const interp = geoInterpolate(a, b);
  const coordinates: [number, number][] = [];
  for (let t = 0; t <= 1.0001; t += 0.025) coordinates.push(interp(t) as [number, number]);
  return coordinates;
}

function visibleOnGlobe(_projection: GeoProjection, point: [number, number], center?: [number, number]) {
  const cam = center || [0, 0];
  const λ = (point[0] * Math.PI) / 180;
  const φ = (point[1] * Math.PI) / 180;
  const λ0 = (cam[0] * Math.PI) / 180;
  const φ0 = (cam[1] * Math.PI) / 180;
  const cosc = Math.sin(φ0) * Math.sin(φ) + Math.cos(φ0) * Math.cos(φ) * Math.cos(λ - λ0);
  return cosc >= -0.01;
}

export class FlowMap {
  features: CountryFeature[] = [];
  featureByName = new Map<string, CountryFeature>();
  centroids: Record<string, [number, number]> = {};
  iso2: Record<string, string> = {};
  corridors: Corridor[] = [];
  clusters: Cluster[] = [];
  featuredIds = new Set(["us-to-mexico", "us-to-india", "us-to-philippines"]);
  activeId = "us-to-india";
  highlight = new Set(["United States", "India"]);
  viewMode: "flat" | "globe" = "globe";
  globeRotation: [number, number, number] = [-78, -18, 0];
  autoRotate = true;
  dragging = false;
  selected = true;
  hoverName = "";
  pinValue = "";
  activeRegion: RegionId | "" = "";
  hoverRegion: RegionId | "" = "";
  regionDim = 0;
  arcProgress = 1;
  mask: LandMask | null = null;
  globeSamples: LandSample[] = [];
  onCountry?: (name: string) => void;
  onCorridor?: (id: string) => void;
  onHover?: (name: string | null) => void;
  onClear?: () => void;
  onDetailAnchor?: (detail: HTMLElement | null, point: { x: number; y: number } | null) => void;
  frameTimes: number[] = [];

  private stages: Stage[] = [];
  private resizeObserver: ResizeObserver | null = null;
  private dirty = true;
  private lastFrame = performance.now();
  private anim: {
    from: [number, number, number];
    to: [number, number, number];
    start: number;
    duration: number;
  } | null = null;
  private dimTarget = 0;
  private arcStart = 0;
  private measure = false;
  private dragMoved = false;

  constructor() {
    this.stages = [this.readStage("hero", true), this.readStage("flows", false)].filter(
      (stage): stage is Stage => Boolean(stage),
    );
    for (const stage of this.stages) {
      this.bindStage(stage);
      this.bindGlobe(stage);
    }
    this.resizeObserver = new ResizeObserver(() => {
      this.dirty = true;
    });
    for (const stage of this.stages) this.resizeObserver.observe(stage.wrap);

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncMotion = () => {
      if (motion.matches) this.autoRotate = false;
    };
    syncMotion();
    motion.addEventListener("change", syncMotion);

    const tick = (now: number) => {
      const dt = Math.min(48, now - this.lastFrame);
      this.lastFrame = now;
      this.stepMotion(now, dt);
      if (this.dirty || this.needsFrame()) this.draw(now);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  startMeasure() {
    this.measure = true;
    this.frameTimes = [];
  }

  stopMeasure() {
    this.measure = false;
    return this.frameTimes.slice();
  }

  setCountries(iso2: Record<string, string>) {
    this.iso2 = iso2;
  }

  setClusters(clusters: Cluster[]) {
    this.clusters = clusters;
    this.dirty = true;
  }

  setPinValue(value: string) {
    if (this.pinValue === value) return;
    this.pinValue = value;
    this.dirty = true;
  }

  setData(features: CountryFeature[], centroids: Record<string, [number, number]>, corridors: Corridor[]) {
    this.features = features;
    this.featureByName = new Map(features.map((feature) => [feature.properties?.name || "", feature]));
    this.centroids = centroids;
    this.corridors = corridors;
    this.mask = buildLandMask(features);
    this.globeSamples = sampleLandGrid(this.mask, window.innerWidth < 720 ? 2.2 : 1.7);
    this.dirty = true;
  }

  setView(mode: "flat" | "globe") {
    this.viewMode = mode;
    document.querySelectorAll<HTMLButtonElement>(".vt").forEach((button) => {
      button.classList.toggle("on", button.dataset.view === mode);
    });
    for (const stage of this.stages) {
      stage.flat.toggleAttribute("hidden", mode !== "flat");
      stage.globe.toggleAttribute("hidden", mode !== "globe");
      stage.wrap.classList.toggle("is-globe", mode === "globe");
      stage.wrap.classList.toggle("is-flat", mode === "flat");
    }
    this.dirty = true;
  }

  setActive(id: string, from: string, to: string) {
    this.selected = true;
    this.activeId = id;
    this.highlight = new Set([from, to]);
    this.arcProgress = prefersReducedMotion() ? 1 : 0;
    this.arcStart = performance.now();
    if (this.viewMode === "globe") this.animateToCorridor(from, to);
    this.dirty = true;
  }

  focusCountry(name: string) {
    this.selected = true;
    this.highlight = new Set([name]);
    const centroid = this.centroids[name];
    if (this.viewMode === "globe" && centroid) this.animateRotation([-centroid[0], -centroid[1], 0]);
    this.dirty = true;
  }

  focusRegion(region: RegionId | "") {
    this.activeRegion = region;
    this.hoverRegion = region;
    this.dimTarget = region ? 1 : 0;
    if (region && this.viewMode === "globe") this.animateRotation(regionDef(region).rotate);
    this.updateRegionPill();
    this.dirty = true;
  }

  previewRegion(region: RegionId | "") {
    this.hoverRegion = region;
    this.dimTarget = region || this.activeRegion ? 1 : 0;
    if (region && this.viewMode === "globe") this.animateRotation(regionDef(region).rotate);
    this.updateRegionPill();
    this.dirty = true;
  }

  clearSelection() {
    this.selected = false;
    this.highlight = new Set();
    this.hoverName = "";
    this.dirty = true;
  }

  draw(now = performance.now()) {
    const t0 = this.measure ? performance.now() : 0;
    for (const stage of this.stages) this.drawStage(stage, now);
    this.dirty = false;
    if (this.measure) this.frameTimes.push(performance.now() - t0);
  }

  detailAnchor(detail: HTMLElement | null) {
    const stage = this.stages.find((item) => item.detail === detail) || this.stages[0];
    if (!stage) return null;
    const name = this.hoverName || [...this.highlight][this.highlight.size - 1] || "";
    return this.projectName(stage, name);
  }

  private needsFrame() {
    return Boolean(
      this.anim ||
        this.dragging ||
        Math.abs(this.regionDim - this.dimTarget) > 0.01 ||
        this.arcProgress < 1 ||
        (this.viewMode === "globe" && this.autoRotate && !prefersReducedMotion()),
    );
  }

  private stepMotion(now: number, dt: number) {
    if (this.anim) {
      const t = Math.min(1, (now - this.anim.start) / this.anim.duration);
      const eased = prefersReducedMotion() ? 1 : easeInOutCubic(t);
      const dLon = shortestLonDelta(this.anim.from[0], this.anim.to[0]);
      this.globeRotation = [
        this.anim.from[0] + dLon * eased,
        this.anim.from[1] + (this.anim.to[1] - this.anim.from[1]) * eased,
        0,
      ];
      this.dirty = true;
      if (t >= 1) this.anim = null;
    } else if (this.viewMode === "globe" && this.autoRotate && !this.dragging && !prefersReducedMotion()) {
      this.globeRotation = [this.globeRotation[0] + dt * 0.0032, this.globeRotation[1], 0];
      this.dirty = true;
    }

    const dimDelta = this.dimTarget - this.regionDim;
    if (Math.abs(dimDelta) > 0.01) {
      const step = prefersReducedMotion() ? 1 : Math.min(1, dt / 240);
      this.regionDim += dimDelta * step;
      this.dirty = true;
    } else {
      this.regionDim = this.dimTarget;
    }

    if (this.arcProgress < 1) {
      this.arcProgress = prefersReducedMotion() ? 1 : Math.min(1, (now - this.arcStart) / 620);
      this.dirty = true;
    }
  }

  private readStage(key: string, featuredOnly: boolean): Stage | null {
    const wrap = document.querySelector<HTMLElement>(`[data-stage="${key}"]`);
    if (!wrap) return null;
    const canvas = wrap.querySelector("canvas");
    const flat = wrap.querySelector<SVGSVGElement>("svg[data-flat]");
    const globe = wrap.querySelector<SVGSVGElement>("svg[data-globe]");
    const pins = wrap.querySelector<HTMLElement>("[data-pins]");
    if (!canvas || !flat || !globe || !pins) return null;
    return {
      wrap,
      canvas,
      flat,
      globe,
      pins,
      detail: wrap.querySelector<HTMLElement>("[data-detail]"),
      pill: wrap.querySelector<HTMLElement>("[data-region-pill]"),
      featuredOnly,
      flatDots: [],
      flatKey: "",
    };
  }

  private bindStage(stage: Stage) {
    const locate = (event: PointerEvent) => {
      const rect = stage.wrap.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    stage.wrap.addEventListener("pointermove", (event) => {
      if (this.dragging) return;
      const point = locate(event);
      const name = this.hitCountry(stage, point.x, point.y);
      if (name === this.hoverName) return;
      this.hoverName = name;
      this.onHover?.(name || null);
      this.dirty = true;
    });
    stage.wrap.addEventListener("pointerleave", () => {
      if (!this.hoverName) return;
      this.hoverName = "";
      this.onHover?.(null);
      this.dirty = true;
    });
    stage.wrap.addEventListener("click", (event) => {
      const target = event.target as HTMLElement;
      if (target.closest(".map-pin, .map-detail, .vt")) return;
      const point = locate(event as PointerEvent);
      if (this.dragMoved) {
        this.dragMoved = false;
        return;
      }
      const name = this.hitCountry(stage, point.x, point.y);
      if (name) this.onCountry?.(name);
      else this.onClear?.();
    });
  }

  private hitCountry(stage: Stage, x: number, y: number) {
    const projection = this.projectionFor(stage, this.viewMode === "globe");
    const inverted = projection.invert?.([x, y]);
    if (!inverted || !this.mask) return "";
    if (this.viewMode === "globe" && !visibleOnGlobe(projection, inverted as [number, number], [-this.globeRotation[0], -this.globeRotation[1]])) return "";
    return countryAt(this.mask, inverted[0], inverted[1]);
  }

  private sizeOf(stage: Stage) {
    const width = Math.max(280, Math.round(stage.wrap.clientWidth));
    const canvasHeight = stage.canvas.clientHeight || stage.wrap.clientHeight;
    const height = Math.max(240, Math.round(canvasHeight));
    return { width, height };
  }

  private projectionFor(stage: Stage, globe: boolean) {
    const { width, height } = this.sizeOf(stage);
    if (globe) {
      const scale = Math.min(width, height) * (width < 720 ? 0.52 : 0.62);
      return geoOrthographic()
        .translate([width * (width < 720 ? 0.5 : 0.58), height * 0.54])
        .scale(scale)
        .rotate(this.globeRotation)
        .clipAngle(90)
        .precision(0.5);
    }
    return geoNaturalEarth1().fitExtent(
      [
        [16, 14],
        [width - 16, height - 14],
      ],
      { type: "Sphere" },
    );
  }

  private regionOf = (name: string) => regionForIso(this.iso2[name]);

  private drawStage(stage: Stage, now: number) {
    if (!this.features.length) return;
    const { width, height } = this.sizeOf(stage);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pixelW = Math.round(width * dpr);
    const pixelH = Math.round(height * dpr);
    if (stage.canvas.width !== pixelW || stage.canvas.height !== pixelH) {
      stage.canvas.width = pixelW;
      stage.canvas.height = pixelH;
      stage.flatKey = "";
    }
    const ctx = stage.canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#0c0e0d";
    ctx.fillRect(0, 0, width, height);

    const globe = this.viewMode === "globe";
    const projection = this.projectionFor(stage, globe);
    const activeRegion = this.hoverRegion || this.activeRegion;
    const camera: [number, number] = [-this.globeRotation[0], -this.globeRotation[1]];
    if (globe) {
      const radius = projection.scale();
      const [cx, cy] = projection.translate();
      ctx.beginPath();
      ctx.fillStyle = "#101412";
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();
      drawGlobeDots(
        ctx,
        this.globeSamples,
        projection,
        (point) => visibleOnGlobe(projection, point, camera),
        this.highlight,
        this.regionOf,
        activeRegion,
        this.regionDim,
      );
      this.drawClusters(ctx, projection, true, activeRegion);
      ctx.restore();
      ctx.beginPath();
      ctx.strokeStyle = "rgba(247, 246, 242, 0.14)";
      ctx.lineWidth = 1;
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const step = width < 520 ? 6.6 : 5.5;
      const key = `${width}x${height}x${step}`;
      if (stage.flatKey !== key) {
        stage.flatDots = buildFlatDots(this.features, projection, width, height, step);
        stage.flatKey = key;
      }
      drawFlatDots(ctx, stage.flatDots, this.highlight, this.regionOf, activeRegion, this.regionDim, Math.max(0.9, step * 0.17));
      this.drawClusters(ctx, projection, false, activeRegion);
    }

    this.drawArcs(ctx, projection, globe, stage.featuredOnly);
    this.drawPins(stage, projection, globe);
    this.placeRegionPill(stage, projection, globe);
    const anchorName = this.hoverName || (this.selected ? [...this.highlight].at(-1) || "" : "");
    if (!this.dragging) this.onDetailAnchor?.(stage.detail, anchorName ? this.projectName(stage, anchorName) : null);
    void now;
  }

  private drawClusters(
    ctx: CanvasRenderingContext2D,
    projection: GeoProjection,
    globe: boolean,
    activeRegion: string,
  ) {
    const max = Math.max(1, ...this.clusters.map((cluster) => cluster.value));
    for (const cluster of this.clusters) {
      const centroid = this.centroids[cluster.name];
      if (!centroid) continue;
      if (globe && !visibleOnGlobe(projection, centroid, [-this.globeRotation[0], -this.globeRotation[1]])) continue;
      const xy = projection(centroid);
      if (!xy) continue;
      const inRegion = !activeRegion || cluster.region === activeRegion;
      const scale = inRegion ? 1 + this.regionDim * 0.18 : 1;
      const radius = (3.2 + Math.sqrt(cluster.value / max) * 7.5) * scale;
      const alpha = inRegion ? 0.92 : 0.92 * (1 - this.regionDim * 0.7);
      ctx.beginPath();
      ctx.fillStyle = `rgba(16, 185, 129, ${0.18 * alpha})`;
      ctx.arc(xy[0], xy[1], radius * 1.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.fillStyle = `rgba(16, 185, 129, ${alpha})`;
      ctx.arc(xy[0], xy[1], radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawArcs(
    ctx: CanvasRenderingContext2D,
    projection: GeoProjection,
    globe: boolean,
    featuredOnly: boolean,
  ) {
    if (!this.selected) return;
    const path = geoPath(projection, ctx);
    const visibleCorridors = featuredOnly
      ? this.corridors.filter((corridor) => this.featuredIds.has(corridor.id) || corridor.id === this.activeId)
      : this.corridors.filter((corridor) => this.featuredIds.has(corridor.id) || corridor.id === this.activeId);
    for (const corridor of visibleCorridors) {
      const a = this.centroids[corridor.from];
      const b = this.centroids[corridor.to];
      if (!a || !b) continue;
      const coords = greatCircle(a, b);
      const on = corridor.id === this.activeId;
      const count = on ? Math.max(2, Math.round(coords.length * this.arcProgress)) : coords.length;
      ctx.beginPath();
      path({ type: "LineString", coordinates: coords.slice(0, count) });
      ctx.strokeStyle = on ? "rgba(16, 185, 129, 0.95)" : "rgba(168, 176, 170, 0.28)";
      ctx.lineWidth = on ? 1.7 : 1.05;
      ctx.lineCap = "round";
      if (on) {
        ctx.shadowColor = "rgba(16, 185, 129, 0.55)";
        ctx.shadowBlur = 8;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    void globe;
  }

  private drawPins(stage: Stage, projection: GeoProjection, globe: boolean) {
    const names = new Set<string>(this.highlight);
    if (this.hoverName) names.add(this.hoverName);
    const active = this.corridors.find((corridor) => corridor.id === this.activeId);
    const existing = new Map(
      Array.from(stage.pins.querySelectorAll<HTMLButtonElement>(".map-pin")).map((node) => [node.dataset.name || "", node]),
    );
    const keep = new Set<string>();
    if (this.selected || this.hoverName) {
      for (const name of names) {
        const centroid = this.centroids[name];
        if (!centroid) continue;
        if (globe && !visibleOnGlobe(projection, centroid, [-this.globeRotation[0], -this.globeRotation[1]])) continue;
        const xy = projection(centroid);
        if (!xy) continue;
        keep.add(name);
        let button = existing.get(name);
        if (!button) {
          button = document.createElement("button");
          button.type = "button";
          button.className = "map-pin";
          button.dataset.name = name;
          button.addEventListener("click", (event) => {
            event.stopPropagation();
            this.onCountry?.(name);
          });
          const pill = document.createElement("span");
          pill.className = "map-pill";
          button.appendChild(pill);
          stage.pins.appendChild(button);
        }
        const iso2 = this.iso2[name] || name.slice(0, 2).toUpperCase();
        const dest = Boolean(active && this.selected && name === active.to);
        const value = dest ? this.pinValue : "";
        button.className = `map-pin ${dest ? "destination" : active && name === active.from ? "origin" : "country"}`;
        button.style.transform = `translate(${xy[0]}px, ${xy[1]}px) translate(-50%, -50%)`;
        button.setAttribute("aria-label", `${name}${value ? `, ${value}` : ""}`);
        const pill = button.querySelector(".map-pill");
        if (pill) {
          pill.textContent = value ? `${iso2}  ${value}` : iso2;
          const flip = xy[0] > stage.wrap.clientWidth * 0.72;
          (pill as HTMLElement).style.left = flip ? "auto" : "14px";
          (pill as HTMLElement).style.right = flip ? "14px" : "auto";
        }
      }
    }
    for (const [name, node] of existing) {
      if (!keep.has(name)) node.remove();
    }
  }

  private updateRegionPill() {
    const region = this.hoverRegion || this.activeRegion;
    for (const stage of this.stages) {
      if (!stage.pill) continue;
      if (!region) {
        stage.pill.classList.remove("show");
        continue;
      }
      const def = regionDef(region);
      const count = Object.values(this.iso2).filter((iso) => regionForIso(iso) === region).length;
      stage.pill.textContent = `${def.label} ${count}`;
      stage.pill.classList.add("show");
    }
  }

  private placeRegionPill(stage: Stage, projection: GeoProjection, globe: boolean) {
    if (!stage.pill || !stage.pill.classList.contains("show")) return;
    const region = this.hoverRegion || this.activeRegion;
    if (!region) return;
    const members = this.clusters.filter((cluster) => cluster.region === region);
    const target = members[0];
    const centroid = target ? this.centroids[target.name] : null;
    if (!centroid) return;
    if (globe && !visibleOnGlobe(projection, centroid, [-this.globeRotation[0], -this.globeRotation[1]])) {
      stage.pill.style.opacity = "0";
      return;
    }
    const xy = projection(centroid);
    if (!xy) return;
    stage.pill.style.opacity = "";
    stage.pill.style.transform = `translate(16px, 16px)`;
  }

  private projectName(stage: Stage, name: string) {
    const centroid = this.centroids[name];
    if (!centroid) return null;
    const projection = this.projectionFor(stage, this.viewMode === "globe");
    if (this.viewMode === "globe" && !visibleOnGlobe(projection, centroid, [-this.globeRotation[0], -this.globeRotation[1]])) return null;
    const xy = projection(centroid);
    if (!xy) return null;
    return { x: xy[0], y: xy[1] };
  }

  private midpointRotation(from: string, to: string): [number, number, number] {
    const a = this.centroids[from];
    const b = this.centroids[to];
    if (!a || !b) return this.globeRotation;
    let best: { lon: number; lat: number; score: number } | null = null;
    for (let lon = -180; lon <= 180; lon += 4) {
      for (let lat = -10; lat <= 45; lat += 4) {
        const center: [number, number] = [lon, lat];
        const score = Math.max(geoDistance(center, a), geoDistance(center, b)) + Math.abs(lat - 18) * 0.004;
        if (!best || score < best.score) best = { lon, lat, score };
      }
    }
    return [-(best?.lon || 0), -(best?.lat || 0), 0];
  }

  private animateToCorridor(from: string, to: string) {
    this.animateRotation(this.midpointRotation(from, to));
  }

  private animateRotation(target: [number, number, number]) {
    this.autoRotate = false;
    if (prefersReducedMotion()) {
      this.globeRotation = target;
      this.anim = null;
      this.dirty = true;
      return;
    }
    this.anim = {
      from: this.globeRotation.slice() as [number, number, number],
      to: target,
      start: performance.now(),
      duration: 780,
    };
  }

  private bindGlobe(stage: Stage) {
    let last: [number, number] | null = null;
    const surface = stage.wrap;
    surface.addEventListener("pointerdown", (event) => {
      if (this.viewMode !== "globe") return;
      this.dragging = true;
      this.dragMoved = false;
      this.autoRotate = false;
      this.anim = null;
      last = [event.clientX, event.clientY];
      surface.setPointerCapture(event.pointerId);
    });
    surface.addEventListener("pointermove", (event) => {
      if (!this.dragging || !last) return;
      const dx = event.clientX - last[0];
      const dy = event.clientY - last[1];
      last = [event.clientX, event.clientY];
      this.dragMoved = true;
      this.globeRotation = [
        this.globeRotation[0] + dx * 0.35,
        Math.max(-55, Math.min(55, this.globeRotation[1] - dy * 0.35)),
        0,
      ];
      this.dirty = true;
    });
    const end = () => {
      this.dragging = false;
      last = null;
    };
    surface.addEventListener("pointerup", end);
    surface.addEventListener("pointercancel", end);
  }
}
