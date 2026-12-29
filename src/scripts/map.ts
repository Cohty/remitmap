import {
  geoDistance,
  geoGraticule,
  geoInterpolate,
  geoNaturalEarth1,
  geoOrthographic,
  geoPath,
  type GeoProjection,
} from "d3-geo";

export type Corridor = {
  id: string;
  from: string;
  to: string;
};

type CountryFeature = GeoJSON.Feature<GeoJSON.Geometry, { name: string; known?: boolean }>;

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl(name: string, attrs: Record<string, string | number> = {}) {
  const el = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  return el;
}

function greatCircle(a: [number, number], b: [number, number]) {
  const interp = geoInterpolate(a, b);
  const coordinates: [number, number][] = [];
  for (let t = 0; t <= 1.0001; t += 0.025) coordinates.push(interp(t) as [number, number]);
  return { type: "LineString" as const, coordinates };
}

function visibleOnGlobe(projection: GeoProjection, point: [number, number]) {
  const rotate = projection.rotate();
  return geoDistance(point, [-rotate[0], -rotate[1]]) <= Math.PI / 2 + 0.01;
}

export class FlowMap {
  features: CountryFeature[] = [];
  centroids: Record<string, [number, number]> = {};
  corridors: Corridor[] = [];
  featuredIds = new Set(["us-to-mexico", "us-to-india", "us-to-philippines"]);
  activeId = "us-to-india";
  highlight = new Set(["United States", "India"]);
  viewMode: "flat" | "globe" = "flat";
  globeRotation: [number, number, number] = [10, -20, 0];
  autoRotate = true;
  dragging = false;
  animating = false;
  onCountry?: (name: string) => void;
  onCorridor?: (id: string) => void;

  constructor() {
    this.bindGlobe(document.getElementById("globe") as SVGSVGElement | null);
    this.bindGlobe(document.getElementById("globe2") as SVGSVGElement | null);
    const start = performance.now();
    let last = start;
    const tick = (now: number) => {
      const dt = Math.min(48, now - last);
      last = now;
      if (this.viewMode === "globe" && this.autoRotate && !this.dragging && !this.animating) {
        this.globeRotation = [this.globeRotation[0] + dt * 0.0035, this.globeRotation[1], 0];
        this.draw();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  setData(features: CountryFeature[], centroids: Record<string, [number, number]>, corridors: Corridor[]) {
    this.features = features;
    this.centroids = centroids;
    this.corridors = corridors;
    this.draw();
  }

  setView(mode: "flat" | "globe") {
    this.viewMode = mode;
    document.querySelectorAll<HTMLButtonElement>(".vt").forEach((button) => {
      button.classList.toggle("on", button.dataset.view === mode);
    });
    for (const id of ["map", "map2"]) {
      document.getElementById(id)?.toggleAttribute("hidden", mode !== "flat");
    }
    for (const id of ["globe", "globe2"]) {
      document.getElementById(id)?.toggleAttribute("hidden", mode !== "globe");
    }
    this.draw();
  }

  setActive(id: string, from: string, to: string) {
    this.activeId = id;
    this.highlight = new Set([from, to]);
    if (this.viewMode === "globe") this.animateToCorridor(from, to);
    else this.draw();
  }

  focusCountry(name: string) {
    this.highlight = new Set([name]);
    const centroid = this.centroids[name];
    if (this.viewMode === "globe" && centroid) this.animateRotation([-centroid[0], -centroid[1], 0]);
    else this.draw();
  }

  draw() {
    if (this.viewMode === "flat") {
      this.drawOne("map", false);
      this.drawOne("map2", false);
    } else {
      this.drawOne("globe", true);
      this.drawOne("globe2", true);
    }
  }

  private drawOne(id: string, globe: boolean) {
    const svg = document.getElementById(id) as SVGSVGElement | null;
    if (!svg || svg.hasAttribute("hidden") || !this.features.length) return;
    const vb = svg.viewBox.baseVal;
    const projection = globe
      ? geoOrthographic()
          .translate([vb.width / 2, vb.height / 2])
          .scale(Math.min(vb.width, vb.height) / 2 - 18)
          .rotate(this.globeRotation)
          .clipAngle(90)
          .precision(0.5)
      : geoNaturalEarth1().fitExtent(
          [
            [10, 12],
            [vb.width - 10, vb.height - 12],
          ],
          { type: "Sphere" },
        );
    this.drawProjection(svg, projection, globe, id);
  }

  private drawProjection(svg: SVGSVGElement, projection: GeoProjection, globe: boolean, id: string) {
    const path = geoPath(projection);
    svg.replaceChildren();
    svg.appendChild(svgEl("path", { d: path({ type: "Sphere" }) || "", class: "ocean" }));
    svg.appendChild(svgEl("path", { d: path(geoGraticule().step([20, 20])()) || "", class: "grat" }));
    for (const feature of this.features) {
      const d = path(feature);
      if (!d) continue;
      const name = feature.properties?.name || "";
      const node = svgEl("path", {
        d,
        class: this.highlight.has(name) ? "land hi" : "land",
        "data-name": name,
      });
      if (feature.properties?.known) {
        node.addEventListener("click", () => this.onCountry?.(name));
      }
      svg.appendChild(node);
    }
    svg.appendChild(svgEl("path", { d: path({ type: "Sphere" }) || "", class: "sphere-line" }));
    const visibleCorridors =
      id === "map" || id === "globe"
        ? this.corridors.filter((corridor) => this.featuredIds.has(corridor.id) || corridor.id === this.activeId)
        : this.corridors;
    for (const corridor of visibleCorridors) {
      const a = this.centroids[corridor.from];
      const b = this.centroids[corridor.to];
      if (!a || !b) continue;
      const on = corridor.id === this.activeId;
      const d = path(greatCircle(a, b));
      if (d) {
        const arc = svgEl("path", { d, class: on ? "arc on" : "arc", "data-id": corridor.id });
        arc.addEventListener("click", () => this.onCorridor?.(corridor.id));
        svg.appendChild(arc);
      }
      for (const point of [a, b]) {
        if (globe && !visibleOnGlobe(projection, point)) continue;
        const xy = projection(point);
        if (!xy) continue;
        svg.appendChild(svgEl("circle", { cx: xy[0], cy: xy[1], r: on ? 5 : 3.5, class: "dot" }));
      }
    }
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
    this.animating = true;
    this.autoRotate = false;
    const start = this.globeRotation.slice() as [number, number, number];
    let dLon = target[0] - start[0];
    while (dLon > 180) dLon -= 360;
    while (dLon < -180) dLon += 360;
    const dLat = target[1] - start[1];
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / 900);
      const eased = 1 - Math.pow(1 - t, 3);
      this.globeRotation = [start[0] + dLon * eased, start[1] + dLat * eased, 0];
      this.draw();
      if (t < 1) requestAnimationFrame(step);
      else this.animating = false;
    };
    requestAnimationFrame(step);
  }

  private bindGlobe(svg: SVGSVGElement | null) {
    if (!svg) return;
    let last: [number, number] | null = null;
    svg.addEventListener("pointerdown", (event) => {
      this.dragging = true;
      this.autoRotate = false;
      last = [event.clientX, event.clientY];
      svg.setPointerCapture(event.pointerId);
    });
    svg.addEventListener("pointermove", (event) => {
      if (!this.dragging || !last) return;
      const dx = event.clientX - last[0];
      const dy = event.clientY - last[1];
      last = [event.clientX, event.clientY];
      this.globeRotation = [
        this.globeRotation[0] + dx * 0.35,
        Math.max(-55, Math.min(55, this.globeRotation[1] - dy * 0.35)),
        0,
      ];
      this.draw();
    });
    const end = () => {
      this.dragging = false;
      last = null;
    };
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", end);
  }
}
