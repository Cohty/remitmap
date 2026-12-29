import {
  clampAmount,
  compareCorridor,
  fxSourceLine,
  indicativeNote,
  resolveCountry,
  resolveView,
  rowCitation,
  type CatalogFile,
  type FxFile,
} from "../lib/corridor";
import {
  formatFee,
  formatFxMargin,
  formatPct,
  formatRecipient,
  formatUsdCompact,
} from "../lib/format";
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
  map: new FlowMap(),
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
  const table = document.querySelector("#compare table");
  const unsupported = $("unsupported");
  unsupported?.remove();

  if (!comparison.supported) {
    if (body) body.replaceChildren();
    if (mobile) mobile.innerHTML = unsupportedMarkup(comparison.reason);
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

async function boot() {
  const [catalog, worldbank, fx, geo] = await Promise.all([
    fetch("/data/catalog.json").then((response) => response.json()),
    fetch("/data/worldbank.json").then((response) => response.json()),
    fetch("/data/fx.json").then((response) => response.json()),
    fetch("/geo/countries.json").then((response) => response.json()),
  ]);
  state.catalog = catalog;
  state.worldbank = worldbank;
  state.fx = fx;

  const centroids = Object.fromEntries(catalog.countries.map((country: Country) => [country.name, country.centroid]));
  state.map.onCountry = (name) => selectCountry(name);
  state.map.onCorridor = (id) => {
    const corridor = catalog.storedCorridors.find((row: { id: string }) => row.id === id);
    if (!corridor) return;
    applyRoute(corridor.from, corridor.to, corridor.id);
    renderCountry(corridor.to);
  };
  state.map.setData(geo.features, centroids, catalog.storedCorridors);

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
  });
  $("amount")?.addEventListener("change", () => {
    readAmountField();
    renderTable();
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
}

boot().catch((error) => {
  console.error(error);
});
