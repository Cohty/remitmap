import {
  clampAmount,
  compareCorridor,
  fxQuote,
  fxSourceLine,
  indicativeNote,
  resolveCountry,
  resolveView,
  rowCitation,
  type CatalogFile,
  type FxFile,
} from "../lib/corridor";
import {
  formatDateLabel,
  formatFee,
  formatFxMargin,
  formatPct,
  formatRate,
  formatRecipient,
  formatUsdCompact,
} from "../lib/format";
import { tweenNumber } from "../lib/motion";
import { regionForIso, type RegionId } from "../lib/regions";
import { chartBarHeightPct, chartMaxCost } from "../lib/chart";
import { compareDelivery } from "../lib/delivery";
import { FlowMap } from "./map";

type Country = {
  name: string;
  iso2: string;
  currency: string;
  centroid: [number, number];
  dedicatedProviders: boolean;
};

type Catalog = CatalogFile & {
  countries: Country[];
  mno: Record<string, { mno: string; subs: string; share: string; note: string }>;
  storedCorridors: { id: string; from: string; to: string; storedUsdBillions: number; href: string }[];
  featuredCorridorIds: string[];
};

type WorldBank = {
  world: { year: number; value: number };
  countries: Record<string, { inflowUsd: number | null; inflowYear: number | null; outflowUsd: number | null; outflowYear: number | null; gdpPct: number | null; gdpYear: number | null }>;
};

const state = {
  catalog: null as Catalog | null,
  worldbank: null as WorldBank | null,
  fx: null as FxFile | null,
  amount: 200,
  from: "United States",
  to: "India",
  activeCorridor: "us-to-india",
  hoverCountry: "" as string,
  hoverRegion: "" as RegionId | "",
  map: new FlowMap(),
  tweens: {} as Record<string, number>,
};

function $(id: string) {
  return document.getElementById(id);
}

function sourceLine() {
  if (!state.catalog || !state.fx) return "";
  const comparison = compareCorridor(state.catalog, state.fx, state.from, state.to, state.amount);
  const modeled = Math.abs(state.amount - 200) > 0.001;
  const modeledText = modeled
    ? " This amount is modeled by treating the stored $200 fee as flat."
    : "";
  return `${fxSourceLine(state.fx, comparison.currency)} ${comparison.reason}${modeledText} Telcoin uses its own modeled fee calculation. ${indicativeNote()} Provider links are not affiliate links.`;
}

function unsupportedMarkup(reason: string) {
  return `<div class="unsupported" id="unsupported"><p>${reason}</p><p>Illustrative default fees are not shown as ranked corridor quotes.</p></div>`;
}

function renderTable() {
  if (!state.catalog || !state.fx) return;
  const comparison = compareCorridor(state.catalog, state.fx, state.from, state.to, state.amount);
  const body = $("rows");
  const mobile = $("mobileRows");
  const table = document.querySelector("#full-compare table");
  const unsupported = $("unsupported");
  unsupported?.remove();

  if (!comparison.supported || !comparison.rows.length) {
    if (body) body.replaceChildren();
    const reason = comparison.supported
      ? `No stored provider quote remains for a $${state.amount} transfer because every stored fee consumes the send amount.`
      : comparison.reason;
    if (mobile) mobile.innerHTML = unsupportedMarkup(reason);
    table?.setAttribute("hidden", "");
    const source = $("source");
    if (source) source.textContent = sourceLine();
    return;
  }

  table?.removeAttribute("hidden");
  const citationFor = (row: { name: string }) => rowCitation(row, comparison.origin, comparison.destination);
  if (body) {
    body.innerHTML = comparison.rows
      .map(
        (row, index) => `
      <tr class="${index === 0 ? "best" : ""}">
        <td><span class="pname">${row.name}</span>${index === 0 ? '<span class="tag">Lowest modeled cost</span>' : ""}<div class="cite">${citationFor(row)}</div></td>
        <td>${formatFee(row.feeUsd)}</td>
        <td>${formatFxMargin(row.fxPct)}</td>
        <td class="cost">${formatPct(row.totalCostPct)}</td>
        <td>${row.recipientGets == null ? "Rate unavailable" : formatRecipient(row.recipientGets, comparison.currency)}</td>
        <td>${row.delivery}</td>
        <td><a class="visit" href="${row.url}" rel="noopener">Get quote</a></td>
      </tr>`,
      )
      .join("");
  }
  if (mobile) {
    mobile.innerHTML = comparison.rows
      .map(
        (row, index) => `
      <article class="mrow ${index === 0 ? "best" : ""}">
        <div class="mtop"><span class="pname">${row.name}</span><span class="mright">${index === 0 ? '<span class="tag">Lowest modeled cost</span>' : ""}<a class="visit" href="${row.url}" rel="noopener">Get quote</a></span></div>
        <div class="cite">${citationFor(row)}</div>
        <div class="mgrid">
          <div><span>Transfer fee</span>${formatFee(row.feeUsd)}</div>
          <div><span>FX margin</span>${formatFxMargin(row.fxPct)}</div>
          <div><span>Total cost</span><b class="cost">${formatPct(row.totalCostPct)}</b></div>
          <div><span>Recipient gets</span>${row.recipientGets == null ? "Rate unavailable" : formatRecipient(row.recipientGets, comparison.currency)}</div>
          <div><span>Delivery</span>${row.delivery}</div>
        </div>
      </article>`,
      )
      .join("");
  }
  const source = $("source");
  if (source) source.textContent = sourceLine();
}

function renderCountry(name: string) {
  const panel = $("country-panel");
  if (!panel || !state.catalog || !state.worldbank) return;
  panel.hidden = false;
  const wb = state.worldbank.countries[name];
  const mno = state.catalog.mno[name];
  $("country-name")!.textContent = name;
  $("country-note")!.textContent = mno?.note || "No stored mobile operator note is available for this country.";
  $("country-inflow")!.textContent = formatUsdCompact(wb?.inflowUsd);
  $("country-outflow")!.textContent = formatUsdCompact(wb?.outflowUsd);
  $("country-gdp")!.textContent = wb?.gdpPct != null ? `${wb.gdpPct.toFixed(1)}% of GDP (${wb.gdpYear})` : "Not available";
  $("country-mno")!.textContent = mno
    ? `Leading mobile network operator: ${mno.mno}. Subscribers: ${mno.subs}. Market share: ${mno.share}.`
    : "Leading mobile network operator: not available in the stored Q1 2025 file.";
  $("country-source")!.textContent = `World Bank balance of payments${wb?.inflowYear ? `, inflows ${wb.inflowYear}` : ""}${wb?.outflowYear ? `, outflows ${wb.outflowYear}` : ""}. Mobile operator figures are stored Q1 2025 notes. Any send-money figures for this country are modeled historical estimates, not live quotes.`;
}

function medianCheapestCost() {
  if (!state.catalog || !state.fx) return null;
  const costs = state.catalog.dedicatedDestinations
    .map((destination) => compareCorridor(state.catalog!, state.fx!, "United States", destination, 200).rows[0]?.totalCostPct)
    .filter((value): value is number => value != null)
    .sort((a, b) => a - b);
  if (!costs.length) return null;
  return costs[Math.floor(costs.length / 2)];
}

function countryIso(name: string) {
  return state.catalog?.countries.find((country) => country.name === name)?.iso2 || "";
}

function detailModel(name: string) {
  if (!state.catalog || !state.fx || !state.worldbank) return null;
  const comparison = compareCorridor(state.catalog, state.fx, state.from, name, state.amount);
  const quote = fxQuote(state.fx, comparison.currency);
  const best = comparison.rows[0];
  const median = medianCheapestCost();
  const wb = state.worldbank.countries[name];
  const elevated = Boolean(best && median != null && best.totalCostPct > median);
  const hidden = !comparison.supported;
  return {
    name,
    iso2: countryIso(name),
    warn: hidden || elevated,
    status: hidden
      ? "Ranked prices hidden for this route. Figures below use stored FX and World Bank totals."
      : elevated
        ? "Modeled historical estimates. Cheapest total cost is above the median of stored United States corridors."
        : "Modeled historical estimates for this corridor, not live quotes.",
    costLabel: hidden ? "Received" : "Cheapest total",
    costValue: hidden ? formatUsdCompact(wb?.inflowUsd) : best ? formatPct(best.totalCostPct) : "Hidden",
    fxValue: quote.rate == null ? "Rate unavailable" : `${formatRate(quote.rate)} ${comparison.currency}`,
    fxSrc: quote.rate == null ? quote.source : `${quote.source}, ${formatDateLabel(quote.date)}`,
    deliveryLabel: hidden ? "Sent" : "Delivery",
    deliveryValue: hidden ? formatUsdCompact(wb?.outflowUsd) : best?.delivery || "Not stored",
    pinValue: hidden ? "" : best ? formatPct(best.totalCostPct) : "",
  };
}

function overlapArea(
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number },
) {
  const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return width * height;
}

function avoidBoxes(wrap: HTMLElement) {
  const wrapRect = wrap.getBoundingClientRect();
  return [...wrap.querySelectorAll<HTMLElement>(".map-pin, .map-pill")].map((node) => {
    const rect = node.getBoundingClientRect();
    return {
      left: rect.left - wrapRect.left - 8,
      top: rect.top - wrapRect.top - 8,
      right: rect.right - wrapRect.left + 8,
      bottom: rect.bottom - wrapRect.top + 8,
    };
  });
}

function placeDetail(card: HTMLElement, point: { x: number; y: number } | null) {
  if (!point) {
    card.classList.remove("show");
    card.hidden = true;
    return;
  }
  const wrap = card.parentElement;
  if (!wrap) return;
  card.hidden = false;
  card.classList.add("show");
  if (window.matchMedia("(max-width: 980px)").matches) {
    card.style.left = "";
    card.style.top = "";
    return;
  }
  const width = wrap.clientWidth;
  const height = wrap.clientHeight;
  const cardW = card.clientWidth || 280;
  const cardH = card.clientHeight || 140;
  const pad = 10;
  const clamp = (left: number, top: number) => ({
    left: Math.min(Math.max(pad, left), Math.max(pad, width - cardW - pad)),
    top: Math.min(Math.max(pad, top), Math.max(pad, height - cardH - pad)),
  });
  const candidates = [
    clamp(point.x + 18, point.y - cardH - 14),
    clamp(point.x - cardW - 18, point.y - cardH - 14),
    clamp(point.x + 18, point.y + 16),
    clamp(point.x - cardW - 18, point.y + 16),
    clamp(point.x - cardW / 2, point.y + 18),
    clamp(point.x - cardW / 2, point.y - cardH - 18),
    clamp(width - cardW - pad, pad),
    clamp(pad, pad),
    clamp(width - cardW - pad, height - cardH - pad),
    clamp(pad, height - cardH - pad),
  ];
  const boxes = avoidBoxes(wrap);
  let best = candidates[0];
  let bestScore = Number.POSITIVE_INFINITY;
  for (const candidate of candidates) {
    const rect = {
      left: candidate.left,
      top: candidate.top,
      right: candidate.left + cardW,
      bottom: candidate.top + cardH,
    };
    const score = boxes.reduce((sum, box) => sum + overlapArea(rect, box), 0);
    if (score < bestScore) {
      best = candidate;
      bestScore = score;
    }
    if (score === 0) break;
  }
  if (window.matchMedia("(max-width: 980px)").matches) {
    card.style.left = "";
    card.style.top = "";
    return;
  }
  card.style.left = `${best.left}px`;
  card.style.top = `${best.top}px`;
}

function renderMapChrome() {
  const name = state.hoverCountry || (state.map.selected ? state.to : "");
  const model = name ? detailModel(name) : null;
  const quote = state.fx ? fxQuote(state.fx, state.catalog?.currencies[state.to] || "USD") : null;
  const liveText = quote ? `Latest reference FX (USD) · ${formatDateLabel(quote.date)}` : "Latest reference FX (USD)";
  const live = $("fxLive");
  if (live) live.textContent = liveText;
  document.querySelectorAll<HTMLElement>("[data-fx-live]").forEach((node) => {
    node.textContent = liveText;
  });
  if (model) state.map.setPinValue(model.pinValue);
  document.querySelectorAll<HTMLElement>("[data-detail]").forEach((card) => {
    if (!model) {
      card.classList.remove("show");
      card.hidden = true;
      return;
    }
    card.hidden = false;
    card.classList.add("show");
    const dot = card.querySelector("[data-detail-dot]");
    dot?.classList.toggle("warn", model.warn);
    const set = (selector: string, value: string) => {
      const node = card.querySelector(selector);
      if (node) node.textContent = value;
    };
    set("[data-detail-name]", model.name);
    set("[data-detail-code]", model.iso2);
    set("[data-detail-status]", model.status);
    const labels = card.querySelectorAll(".detail-stats span");
    if (labels[0]) labels[0].textContent = model.costLabel;
    if (labels[2]) labels[2].textContent = model.deliveryLabel;
    set("[data-detail-cost]", model.costValue);
    set("[data-detail-fx]", model.fxValue);
    set("[data-detail-fx-src]", model.fxSrc);
    set("[data-detail-delivery]", model.deliveryValue);
    placeDetail(card, state.map.detailAnchor(card));
  });
}

function setCorridorActive(id: string) {
  state.activeCorridor = id;
  document.querySelectorAll<HTMLElement>("[data-id]").forEach((node) => {
    node.classList.toggle("on", node.dataset.id === id);
  });
}

function applyRoute(from: string, to: string, corridorId?: string) {
  state.from = from;
  state.to = to;
  const fromSelect = $("from") as HTMLSelectElement | null;
  const toSelect = $("to") as HTMLSelectElement | null;
  if (fromSelect) fromSelect.value = from;
  if (toSelect) toSelect.value = to;
  const corridor =
    state.catalog?.storedCorridors.find((row) => row.id === corridorId) ||
    state.catalog?.storedCorridors.find((row) => row.from === from && row.to === to);
  if (corridor) {
    setCorridorActive(corridor.id);
    state.map.setActive(corridor.id, corridor.from, corridor.to);
  } else {
    state.map.focusCountry(to);
  }
  renderTable();
  renderMapChrome();
  renderDashboard();
}

function setTween(id: string, next: number, format: (value: number) => string) {
  const node = $(id);
  if (!node) return;
  const from = state.tweens[id] ?? next;
  state.tweens[id] = next;
  tweenNumber(from, next, 420, (value) => {
    node.textContent = format(value);
  });
}

function renderDashboard() {
  if (!state.catalog || !state.fx || !state.worldbank) return;
  const comparison = compareCorridor(state.catalog, state.fx, state.from, state.to, state.amount);
  const best = comparison.rows[0];
  const fastest = [...comparison.rows].sort((a, b) => compareDelivery(a.delivery, b.delivery))[0];
  const summary = $("dashSummary");
  const usdNote = $("usdNote");
  if (usdNote) usdNote.hidden = state.from === "United States";
  if (summary) {
    summary.textContent = comparison.supported && best
      ? `${state.from} to ${state.to} · cheapest modeled total ${formatPct(best.totalCostPct)} · ${comparison.rows.length} providers compared`
      : `${state.from} to ${state.to} · ranked prices hidden · Latest reference FX (USD) ${comparison.rate == null ? "unavailable" : formatRate(comparison.rate) + " " + comparison.currency}`;
  }
  if (comparison.supported && best) {
    setTween("kpiCost", best.totalCostPct, (value) => formatPct(value));
    $("kpiCostNote")!.textContent = `${best.name} · modeled historical`;
    setTween("kpiProviders", comparison.rows.length, (value) => String(Math.round(value)));
    $("kpiProvidersNote")!.textContent = `${state.from} to ${state.to}`;
    $("kpiDelivery")!.textContent = fastest?.delivery || "Not stored";
    $("kpiDeliveryNote")!.textContent = fastest ? `${fastest.name} · modeled, non-live` : "No stored delivery time";
    if (best.recipientGets != null) setTween("heroReceived", best.recipientGets, (value) => formatRecipient(value, comparison.currency));
    else $("heroReceived")!.textContent = "Rate unavailable";
    $("heroCaption")!.textContent = `Modeled historical recipient amount for a $${state.amount} USD reference transfer from ${state.from} to ${state.to}, not a live quote.`;
  } else {
    $("kpiCost")!.textContent = "Hidden";
    $("kpiCostNote")!.textContent = comparison.supported ? "No quote remains at this amount" : "Ranked prices hidden";
    $("kpiProviders")!.textContent = "0";
    $("kpiProvidersNote")!.textContent = `${state.from} to ${state.to}`;
    $("kpiDelivery")!.textContent = "Not stored";
    $("kpiDeliveryNote")!.textContent = "No stored delivery time";
    const inflow = state.worldbank.countries[state.to];
    $("heroReceived")!.textContent = formatUsdCompact(inflow?.inflowUsd);
    $("heroCaption")!.textContent = `Annual remittances received by ${state.to}: ${formatUsdCompact(inflow?.inflowUsd)}${inflow?.inflowYear ? ` in ${inflow.inflowYear}` : ""}. Ranked prices are hidden for this corridor.`;
  }
  if (comparison.rate != null) setTween("kpiFx", comparison.rate, (value) => `${formatRate(value)} ${comparison.currency}`);
  else $("kpiFx")!.textContent = "Rate unavailable";
  $("kpiFxNote")!.textContent = `${comparison.fxSource}, ${formatDateLabel(comparison.fxDate)}`;

  const chart = $("costChart");
  const rank = $("rankList");
  if (chart) {
    if (!comparison.supported || !comparison.rows.length) {
      chart.innerHTML = `<p class="note-inline">${comparison.supported ? "No stored quote remains at this amount." : "Ranked prices are hidden for this corridor."}</p>`;
    } else {
      const max = chartMaxCost(comparison.rows.map((row) => row.totalCostPct));
      chart.innerHTML = comparison.rows
        .map((row) => {
          const feePct = (row.feeUsd / state.amount) * 100;
          const stacked = Number.isFinite(feePct) && Number.isFinite(row.fxPct);
          return `
        <div class="bar-col">
          <div class="bar-plot">
            <div class="bar-stack${stacked ? "" : " total-only"}" style="height:${chartBarHeightPct(row.totalCostPct, max)}%">
              <i class="bar-fx" style="flex:${stacked ? `${Math.max(row.fxPct, 0)} 1 0%` : "1 1 0%"}"></i>
              <i class="bar-fee${row.feeUsd === 0 ? " is-free" : ""}" style="flex:${!stacked || row.feeUsd === 0 ? "0 0 0" : `${Math.max(feePct, 0)} 1 0%`}"></i>
            </div>
          </div>
          <span>${row.name}</span>
          <b>${formatPct(row.totalCostPct)}</b>
          <small>${stacked ? `${row.feeUsd === 0 ? "Free" : formatFee(row.feeUsd)} fee, FX ${formatFxMargin(row.fxPct)}` : "Total only"}</small>
        </div>`;
        })
        .join("");
    }
  }
  if (rank) {
    if (!comparison.supported || !comparison.rows.length) {
      rank.innerHTML = `<p class="note-inline">${comparison.supported ? "No stored quote remains at this amount." : comparison.reason}</p>`;
    } else {
      rank.innerHTML = comparison.rows
        .map(
          (row, index) => `
        <div class="rank-row${index === 0 ? " best" : ""}">
          <div>
            <strong>${row.name}</strong>
            <small>${row.recipientGets == null ? "Rate unavailable" : formatRecipient(row.recipientGets, comparison.currency)} · ${row.delivery}</small>
          </div>
          <a class="visit" href="${row.url}" rel="noopener">View</a>
        </div>`,
        )
        .join("");
    }
  }
}

function bindRegions() {
  const setDim = (region: string) => {
    document.querySelectorAll(".region-bar, .region-legend").forEach((node) => node.classList.toggle("dim", Boolean(region)));
    document.querySelectorAll<HTMLElement>("[data-region]").forEach((node) => {
      node.classList.toggle("on", node.dataset.region === region);
    });
  };
  document.querySelectorAll<HTMLElement>("[data-region]").forEach((node) => {
    node.addEventListener("pointerenter", () => {
      const region = (node.dataset.region || "") as RegionId;
      state.hoverRegion = region;
      setDim(region);
      state.map.previewRegion(region);
    });
    node.addEventListener("pointerleave", () => {
      state.hoverRegion = "";
      setDim(state.map.activeRegion);
      state.map.previewRegion(state.map.activeRegion);
    });
    node.addEventListener("click", () => {
      const region = (node.dataset.region || "") as RegionId;
      const next = state.map.activeRegion === region ? "" : region;
      state.map.focusRegion(next);
      setDim(next);
    });
  });
}

function selectCountry(name: string) {
  applyRoute(state.from === name ? "United States" : state.from, name);
  renderCountry(name);
  $("country-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function bindSearch() {
  const input = $("country-search") as HTMLInputElement | null;
  const results = $("country-results");
  if (!input || !results || !state.catalog) return;
  const names = state.catalog.countries.map((country) => country.name).sort();
  const render = () => {
    const query = input.value.trim().toLowerCase();
    results.replaceChildren();
    if (!query) {
      results.classList.remove("open");
      return;
    }
    const matches = names
      .filter((name) => name.toLowerCase().startsWith(query))
      .concat(names.filter((name) => !name.toLowerCase().startsWith(query) && name.toLowerCase().includes(query)))
      .slice(0, 8);
    if (!matches.length) {
      const empty = document.createElement("div");
      empty.className = "search-empty";
      empty.textContent = "No countries found";
      results.appendChild(empty);
    } else {
      for (const name of matches) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "search-item";
        button.textContent = name;
        button.addEventListener("click", () => {
          input.value = name;
          results.classList.remove("open");
          selectCountry(name);
        });
        results.appendChild(button);
      }
    }
    results.classList.add("open");
  };
  input.addEventListener("input", render);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      const first = results.querySelector("button");
      if (first) first.click();
    }
  });
}

function readAmountField() {
  const input = $("amount") as HTMLInputElement | null;
  const amount = clampAmount(input?.value);
  if (input) input.value = String(amount);
  state.amount = amount;
  return amount;
}

async function readJson(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(url);
  return response.json();
}

async function boot() {
  const [catalog, worldbank, fx, geo] = await Promise.all([
    readJson("/data/catalog.json"),
    readJson("/data/worldbank.json"),
    readJson("/data/fx.json"),
    readJson("/geo/countries.json"),
  ]);
  state.catalog = catalog;
  state.worldbank = worldbank;
  state.fx = fx;

  const centroids = Object.fromEntries(catalog.countries.map((country: Country) => [country.name, country.centroid]));
  const iso2 = Object.fromEntries(catalog.countries.map((country: Country) => [country.name, country.iso2]));
  state.map.setCountries(iso2);
  state.map.onCountry = (name) => selectCountry(name);
  state.map.onCorridor = (id) => {
    const corridor = catalog.storedCorridors.find((row: { id: string }) => row.id === id);
    if (!corridor) return;
    applyRoute(corridor.from, corridor.to, corridor.id);
    renderCountry(corridor.to);
  };
  state.map.onHover = (name) => {
    state.hoverCountry = name || "";
    renderMapChrome();
  };
  state.map.onClear = () => {
    state.hoverCountry = "";
    state.map.clearSelection();
    renderMapChrome();
  };
  state.map.onDetailAnchor = () => {
    if (!state.hoverCountry && !state.map.selected) return;
    document.querySelectorAll<HTMLElement>("[data-detail]").forEach((card) => {
      const point = state.map.detailAnchor(card);
      if (!point) return;
      card.hidden = false;
      card.classList.add("show");
      placeDetail(card, point);
    });
  };
  state.map.setData(geo.features, centroids, catalog.storedCorridors);
  const destinations = [...new Set(catalog.storedCorridors.map((row: { to: string }) => row.to))];
  state.map.setClusters(
    destinations.map((name) => ({
      name,
      iso2: iso2[name] || "",
      value: worldbank.countries[name]?.inflowUsd || 1,
      region: regionForIso(iso2[name]),
    })),
  );
  bindRegions();
  (window as Window & { __remitmap?: { map: FlowMap } }).__remitmap = { map: state.map };

  document.querySelectorAll<HTMLButtonElement>(".vt").forEach((button) => {
    button.addEventListener("click", () => state.map.setView(button.dataset.view === "globe" ? "globe" : "flat"));
  });
  document.querySelectorAll<HTMLButtonElement>("#mapChips .chip").forEach((button) => {
    button.addEventListener("click", () => {
      const corridor = catalog.storedCorridors.find((row: { id: string }) => row.id === button.dataset.id);
      if (!corridor) return;
      applyRoute(corridor.from, corridor.to, corridor.id);
      renderCountry(corridor.to);
    });
  });

  const form = $("calc") as HTMLFormElement | null;
  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    readAmountField();
    renderTable();
    renderMapChrome();
    renderDashboard();
  });
  $("amount")?.addEventListener("change", () => {
    readAmountField();
    renderTable();
    renderMapChrome();
    renderDashboard();
  });
  $("from")?.addEventListener("change", () => {
    const next = resolveCountry(($("from") as HTMLSelectElement).value, catalog.countries) || "United States";
    applyRoute(next, state.to);
  });
  $("to")?.addEventListener("change", () => {
    const next = resolveCountry(($("to") as HTMLSelectElement).value, catalog.countries) || "India";
    applyRoute(state.from, next);
    renderCountry(next);
  });

  document.querySelectorAll<HTMLButtonElement>(".lb-tab").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".lb-tab").forEach((tab) => tab.classList.toggle("on", tab === button));
      const receivers = $("lb-receivers");
      const senders = $("lb-senders");
      if (receivers) receivers.hidden = button.dataset.lb !== "receivers";
      if (senders) senders.hidden = button.dataset.lb !== "senders";
    });
  });
  document.querySelectorAll<HTMLButtonElement>(".lb-row").forEach((button) => {
    button.addEventListener("click", () => {
      if (button.dataset.country) selectCountry(button.dataset.country);
    });
  });

  bindSearch();

  const params = new URLSearchParams(window.location.search);
  const country = resolveCountry(params.get("country"), catalog.countries);
  const to = resolveCountry(params.get("to"), catalog.countries);
  const from = resolveCountry(params.get("from"), catalog.countries) || "United States";
  const amount = clampAmount(params.get("amount") ?? 200);
  const view = resolveView(params.get("view"));
  const amountInput = $("amount") as HTMLInputElement | null;
  if (amountInput) amountInput.value = String(amount);
  state.amount = amount;
  state.map.setView(view);

  if (country) selectCountry(country);
  else if (to) {
    applyRoute(from, to);
    renderCountry(to);
  } else {
    applyRoute("United States", "India", "us-to-india");
  }
  document.querySelector(".dash")?.classList.remove("is-loading");
}

boot().catch(() => {
  const live = document.getElementById("fxLive");
  if (live && !/\d/.test(live.textContent || "")) {
    live.textContent = "Latest reference FX (USD) · cached date unavailable";
  }
});
