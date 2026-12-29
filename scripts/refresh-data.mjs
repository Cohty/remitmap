#!/usr/bin/env node
/**
 * Build-time data refresh for RemitMap.
 * Fetches World Bank BoP remittance indicators and ECB FX rates, validates them,
 * and writes typed JSON. If the network is unavailable, the committed JSON is kept
 * after a local validation pass.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { feature } from "topojson-client";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA_DIR = path.join(ROOT, "src", "data");
const PUBLIC_DATA = path.join(ROOT, "public", "data");
const PUBLIC_GEO = path.join(ROOT, "public", "geo");

const WB_INDICATORS = {
  inflow: "BX.TRF.PWKR.CD.DT",
  outflow: "BM.TRF.PWKR.CD.DT",
  gdpPct: "BX.TRF.PWKR.DT.GD.ZS",
};

const ATLAS_NAME_MAP = {
  "United States of America": "United States",
  "Dem. Rep. Congo": "DR Congo",
  Congo: "Republic of Congo",
  "Dominican Rep.": "Dominican Republic",
  "Central African Rep.": "Central African Republic",
  "Eq. Guinea": "Equatorial Guinea",
  "S. Sudan": "South Sudan",
  "Solomon Is.": "Solomon Islands",
  "Bosnia and Herz.": "Bosnia and Herzegovina",
  "Falkland Is.": "Falkland Islands",
  "W. Sahara": "Western Sahara",
  "N. Cyprus": null,
  Somaliland: "Somalia",
  "Czech Rep.": "Czech Republic",
  Czechia: "Czech Republic",
  Macedonia: "North Macedonia",
  "United Arab Emirates": "UAE",
  eSwatini: null,
  "Côte d'Ivoire": "Ivory Coast",
  "Timor-Leste": "Timor-Leste",
  Palestine: "Palestine",
  Kosovo: "Kosovo",
};

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
}

function loadLegacyData() {
  const source = fs.readFileSync(path.join(ROOT, "data.js"), "utf8");
  const sandbox = { window: {}, console };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: "data.js" });
  return sandbox.window;
}

function cleanCopy(value) {
  return String(value || "")
    .replaceAll("—", ", ")
    .replaceAll("–", " to ")
    .replaceAll("→", " to ")
    .replaceAll("←", " from ")
    .replace(/\s+,/g, ",")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function roundCoord(value) {
  return Math.round(value * 100) / 100;
}

function simplifyRing(ring) {
  const out = [];
  for (const point of ring) {
    const next = [roundCoord(point[0]), roundCoord(point[1])];
    const prev = out[out.length - 1];
    if (!prev || prev[0] !== next[0] || prev[1] !== next[1]) out.push(next);
  }
  if (out.length && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) {
    out.push(out[0]);
  }
  return out.length >= 4 ? out : ring;
}

function simplifyGeometry(geometry) {
  if (!geometry) return geometry;
  if (geometry.type === "Polygon") {
    return { type: "Polygon", coordinates: geometry.coordinates.map(simplifyRing) };
  }
  if (geometry.type === "MultiPolygon") {
    return {
      type: "MultiPolygon",
      coordinates: geometry.coordinates.map((polygon) => polygon.map(simplifyRing)),
    };
  }
  return geometry;
}

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function corridorSlug(from, to) {
  const fromCode = from === "United States" ? "us" : slugify(from);
  return `${fromCode}-to-${slugify(to)}`;
}

async function fetchJson(url, timeoutMs = 25000) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error(`${url} -> ${response.status}`);
  return response.json();
}

function latestByCountry(rows) {
  const latest = new Map();
  for (const row of rows || []) {
    if (row?.value == null || !row.countryiso3code) continue;
    const iso3 = row.countryiso3code;
    const year = Number(row.date);
    const prev = latest.get(iso3);
    if (!prev || year > prev.year) {
      latest.set(iso3, {
        iso2: row.country?.id || null,
        iso3,
        name: row.country?.value || null,
        year,
        value: Number(row.value),
      });
    }
  }
  return latest;
}

async function fetchWorldBank() {
  const indicators = {};
  for (const [key, code] of Object.entries(WB_INDICATORS)) {
    const url = `https://api.worldbank.org/v2/country/all/indicator/${code}?format=json&per_page=20000&date=2018:2026`;
    const payload = await fetchJson(url, 40000);
    if (!Array.isArray(payload) || !Array.isArray(payload[1])) {
      throw new Error(`World Bank ${code} returned an unexpected payload`);
    }
    indicators[key] = latestByCountry(payload[1]);
  }

  const worldUrl =
    "https://api.worldbank.org/v2/country/WLD/indicator/BX.TRF.PWKR.CD.DT?format=json&mrv=5&per_page=5";
  const worldPayload = await fetchJson(worldUrl);
  const worldRows = (worldPayload[1] || []).filter((row) => row.value != null);
  if (!worldRows.length) throw new Error("World Bank world inflow total is missing");
  worldRows.sort((a, b) => Number(b.date) - Number(a.date));
  const world = {
    year: Number(worldRows[0].date),
    value: Number(worldRows[0].value),
    source: "World Bank",
    indicator: WB_INDICATORS.inflow,
    lastUpdated: worldPayload[0]?.lastupdated || null,
  };
  return { indicators, world, fetchedAt: new Date().toISOString() };
}

function buildWorldBankFile(geo, fetched) {
  const iso2ToName = Object.fromEntries(
    Object.entries(geo.ISO2).map(([name, iso2]) => [iso2, name]),
  );
  const countries = {};
  for (const [name, iso2] of Object.entries(geo.ISO2)) {
    const inflow = [...fetched.indicators.inflow.values()].find((row) => row.iso2 === iso2);
    const outflow = [...fetched.indicators.outflow.values()].find((row) => row.iso2 === iso2);
    const gdp = [...fetched.indicators.gdpPct.values()].find((row) => row.iso2 === iso2);
    countries[name] = {
      iso2,
      inflowUsd: inflow?.value ?? null,
      inflowYear: inflow?.year ?? null,
      outflowUsd: outflow?.value ?? null,
      outflowYear: outflow?.year ?? null,
      gdpPct: gdp?.value ?? null,
      gdpYear: gdp?.year ?? null,
    };
  }

  const receivers = Object.entries(countries)
    .filter(([, row]) => Number.isFinite(row.inflowUsd) && row.inflowUsd > 0)
    .sort((a, b) => b[1].inflowUsd - a[1].inflowUsd)
    .slice(0, 15)
    .map(([name, row]) => ({
      name,
      iso2: row.iso2,
      valueUsd: row.inflowUsd,
      year: row.inflowYear,
    }));

  const senders = Object.entries(countries)
    .filter(([, row]) => Number.isFinite(row.outflowUsd) && row.outflowUsd > 0)
    .sort((a, b) => b[1].outflowUsd - a[1].outflowUsd)
    .slice(0, 15)
    .map(([name, row]) => ({
      name,
      iso2: row.iso2,
      valueUsd: row.outflowUsd,
      year: row.outflowYear,
    }));

  return {
    source: "World Bank World Development Indicators, personal remittances",
    indicators: WB_INDICATORS,
    fetchedAt: fetched.fetchedAt,
    world: fetched.world,
    countries,
    leaderboard: { receivers, senders },
    iso2ToName,
  };
}

async function fetchFx(currencies) {
  const needed = [...new Set(Object.values(currencies).filter((code) => code && code !== "USD"))];
  let frankfurter;
  try {
    frankfurter = await fetchJson("https://api.frankfurter.dev/v1/latest?base=USD");
  } catch {
    frankfurter = await fetchJson("https://api.frankfurter.app/latest?from=USD");
  }
  if (!frankfurter?.rates || !frankfurter.date) {
    throw new Error("Frankfurter returned no ECB rates");
  }

  const rates = { USD: 1, ...frankfurter.rates };
  const sources = Object.fromEntries(Object.keys(rates).map((code) => [code, "ECB via Frankfurter"]));
  const dates = Object.fromEntries(Object.keys(rates).map((code) => [code, frankfurter.date]));

  const missing = needed.filter((code) => rates[code] == null);
  if (missing.length) {
    try {
      const fallback = await fetchJson("https://open.er-api.com/v6/latest/USD");
      if (fallback?.result === "success" && fallback.rates) {
        const fallbackDate = fallback.time_last_update_unix
          ? new Date(Number(fallback.time_last_update_unix) * 1000).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10);
        for (const code of missing) {
          if (fallback.rates[code] != null) {
            rates[code] = Number(fallback.rates[code]);
            sources[code] = "ExchangeRate-API";
            dates[code] = fallbackDate;
          }
        }
      }
    } catch (error) {
      console.warn("Secondary FX source unavailable:", error.message);
    }
  }

  return {
    base: "USD",
    date: frankfurter.date,
    fetchedAt: new Date().toISOString(),
    source: "European Central Bank reference rates via Frankfurter",
    rates,
    sources,
    dates,
  };
}

function validateWorldBank(wb, geo) {
  if (!wb?.world?.value || wb.world.value < 5e11) {
    throw new Error("World remittance total is missing or implausibly small");
  }
  if (!wb.world.year || wb.world.year < 2023) {
    throw new Error(`World Bank year ${wb.world.year} is older than the allowed window`);
  }
  if (!wb.leaderboard?.receivers?.length || !wb.leaderboard?.senders?.length) {
    throw new Error("Leaderboard could not be built from World Bank series");
  }
  const india = wb.countries?.India;
  if (!india?.inflowUsd) throw new Error("India inflow is missing from World Bank data");
  for (const name of Object.keys(geo.ISO2)) {
    if (!wb.countries[name]) throw new Error(`World Bank file is missing ${name}`);
  }
}

function validateFx(fx) {
  for (const code of ["INR", "MXN", "PHP", "EUR", "GBP"]) {
    if (!(fx.rates?.[code] > 0)) throw new Error(`FX rate missing for ${code}`);
  }
  const ageDays = (Date.now() - Date.parse(fx.date)) / 86400000;
  if (!Number.isFinite(ageDays) || ageDays > 14) {
    throw new Error(`ECB FX date ${fx.date} is older than the allowed window`);
  }
}

function validateCatalog(catalog) {
  if (catalog.countries.length !== 169) {
    throw new Error(`Expected 169 countries, found ${catalog.countries.length}`);
  }
  for (const [dest, rows] of Object.entries(catalog.providers)) {
    if (dest !== "default" && !catalog.countries.some((c) => c.name === dest)) {
      throw new Error(`Unknown provider destination ${dest}`);
    }
    for (const row of rows) {
      if (row.feeUsd < 0 || row.fxPct < 0) {
        throw new Error(`Negative fee or margin for ${row.name} to ${dest}`);
      }
    }
  }
}

function buildCatalog(legacy, geo) {
  const dedicated = Object.keys(legacy.PROVIDERS).filter((name) => name !== "default");
  const countries = Object.values(geo.NAMES)
    .slice()
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({
      name,
      iso2: geo.ISO2[name],
      currency: legacy.CURRENCY[name] || "USD",
      centroid: geo.CENS[name],
      slug: slugify(name),
      dedicatedProviders: dedicated.includes(name),
    }));

  const providers = {};
  for (const [dest, rows] of Object.entries(legacy.PROVIDERS)) {
    const corridorOrigin = "United States";
    const corridorLabel = dest === "default" ? "Illustrative default set" : `${corridorOrigin} to ${dest}`;
    providers[dest] = rows.map((row) => ({
      name: row.name,
      feeUsd: Number(row.fee_usd),
      fxPct: Number(row.fx_pct),
      delivery: cleanCopy(row.delivery),
      type: row.type,
      url: row.name === "Telcoin" ? "https://www.telco.in/en" : row.url,
      note: cleanCopy(row.note || ""),
      mnoPartner: Boolean(row.mno),
      origin: dest === "default" ? null : corridorOrigin,
      destination: dest === "default" ? null : dest,
      corridor: corridorLabel,
      benchmarkPeriod: "Q1 2025",
      benchmarkSource: row.name === "Telcoin"
        ? "RemitMap Telcoin helper fee model"
        : "Modeled historical estimate from stored legacy figures",
      rpwVerified: false,
      benchmarkAmountUsd: 200,
      illustrative: dest === "default" || row.name === "Telcoin",
    }));
  }

  const storedCorridors = geo.CORRIDORS.map((row) => ({
    id: corridorSlug(row.f, row.t),
    from: row.f,
    to: row.t,
    storedUsdBillions: row.v,
    tier: row.tier,
    href: `/send/${corridorSlug(row.f, row.t)}`,
  }));

  const featured = ["us-to-mexico", "us-to-india", "us-to-philippines"];
  const dedicatedPages = dedicated.map((to) => ({
    id: corridorSlug("United States", to),
    from: "United States",
    to,
    href: `/send/${corridorSlug("United States", to)}`,
    dedicated: true,
  }));

  const pageMap = new Map();
  for (const row of dedicatedPages) pageMap.set(row.id, row);
  for (const row of storedCorridors) {
    if (!pageMap.has(row.id)) {
      pageMap.set(row.id, {
        id: row.id,
        from: row.from,
        to: row.to,
        href: row.href,
        dedicated: dedicated.includes(row.to),
        storedUsdBillions: row.storedUsdBillions,
      });
    } else {
      pageMap.get(row.id).storedUsdBillions = row.storedUsdBillions;
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    benchmark: {
      amountUsd: 200,
      period: "Q1 2025",
      source: "Modeled historical estimates from stored legacy figures, not direct World Bank RPW quotes",
      rpwVerified: false,
      feeTreatment: "Stored fees are for a $200 transfer and are treated as flat when modeling other amounts.",
    },
    mnoPeriod: "Q1 2025",
    countries,
    currencies: legacy.CURRENCY,
    mno: Object.fromEntries(
      Object.entries(legacy.MNO_DATA).map(([name, row]) => [
        name,
        { ...row, note: cleanCopy(row.note || "") },
      ]),
    ),
    providers,
    dedicatedDestinations: dedicated,
    storedCorridors,
    featuredCorridorIds: featured,
    corridorPages: [...pageMap.values()].sort((a, b) => a.id.localeCompare(b.id)),
    telcoinMnoCountries: [...(legacy.TELCOIN_MNO_COUNTRIES || [])],
  };
}

async function buildGeo(geoMeta) {
  const atlasPath = path.join(DATA_DIR, "countries-50m.json");
  if (!fs.existsSync(atlasPath)) {
    const atlas = await fetchJson("https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json", 40000);
    writeJson(atlasPath, atlas);
  }
  const topo = readJson(atlasPath);
  const collection = feature(topo, topo.objects.countries);
  const isoByName = geoMeta.ISO2;
  const nameByIso = Object.fromEntries(Object.entries(isoByName).map(([name, iso]) => [iso, name]));

  const features = [];
  for (const feat of collection.features) {
    const atlasName = feat.properties?.name;
    if (!atlasName || atlasName === "Antarctica") continue;
    const mapped = Object.prototype.hasOwnProperty.call(ATLAS_NAME_MAP, atlasName)
      ? ATLAS_NAME_MAP[atlasName]
      : atlasName;
    if (!mapped) continue;
    const iso2 = isoByName[mapped] || null;
    features.push({
      type: "Feature",
      id: feat.id,
      properties: {
        atlasName,
        name: mapped,
        iso2,
        known: Boolean(iso2),
      },
      geometry: simplifyGeometry(feat.geometry),
    });
  }

  const known = new Set(features.filter((f) => f.properties.known).map((f) => f.properties.name));
  const missing = Object.keys(isoByName).filter((name) => !known.has(name));
  return {
    type: "FeatureCollection",
    features,
    missingFromAtlas: missing,
    nameByIso,
  };
}

function copyPublic(catalog, wb, fx, geojson) {
  writeJson(path.join(PUBLIC_DATA, "catalog.json"), catalog);
  writeJson(path.join(PUBLIC_DATA, "worldbank.json"), wb);
  writeJson(path.join(PUBLIC_DATA, "fx.json"), fx);
  fs.mkdirSync(PUBLIC_GEO, { recursive: true });
  fs.writeFileSync(
    path.join(PUBLIC_GEO, "countries.json"),
    JSON.stringify({
      type: "FeatureCollection",
      features: geojson.features,
    }),
  );
}

async function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const geo = readJson(path.join(DATA_DIR, "geo-meta.json"));
  const legacy = loadLegacyData();
  const catalog = buildCatalog(legacy, geo);
  validateCatalog(catalog);
  writeJson(path.join(DATA_DIR, "catalog.json"), catalog);

  let wb;
  let fx;
  let usedFallback = false;

  try {
    const fetched = await fetchWorldBank();
    wb = buildWorldBankFile(geo, fetched);
    validateWorldBank(wb, geo);
    writeJson(path.join(DATA_DIR, "worldbank.json"), wb);
  } catch (error) {
    const fallbackPath = path.join(DATA_DIR, "worldbank.json");
    if (!fs.existsSync(fallbackPath)) throw error;
    console.warn("World Bank refresh failed, using committed JSON:", error.message);
    wb = readJson(fallbackPath);
    validateWorldBank(wb, geo);
    usedFallback = true;
  }

  try {
    fx = await fetchFx(legacy.CURRENCY);
    validateFx(fx);
    writeJson(path.join(DATA_DIR, "fx.json"), fx);
  } catch (error) {
    const fallbackPath = path.join(DATA_DIR, "fx.json");
    if (!fs.existsSync(fallbackPath)) throw error;
    console.warn("FX refresh failed, using committed JSON:", error.message);
    fx = readJson(fallbackPath);
    validateFx(fx);
    usedFallback = true;
  }

  let geojson;
  try {
    geojson = await buildGeo(geo);
    writeJson(path.join(DATA_DIR, "atlas-meta.json"), {
      featureCount: geojson.features.length,
      missingFromAtlas: geojson.missingFromAtlas,
    });
  } catch (error) {
    const fallbackPath = path.join(PUBLIC_GEO, "countries.json");
    if (!fs.existsSync(fallbackPath)) throw error;
    console.warn("Atlas refresh failed, using committed GeoJSON:", error.message);
    geojson = readJson(fallbackPath);
    usedFallback = true;
  }

  copyPublic(catalog, wb, fx, geojson);
  writeJson(path.join(DATA_DIR, "refresh-meta.json"), {
    refreshedAt: new Date().toISOString(),
    usedFallback,
    worldUsd: wb.world.value,
    worldYear: wb.world.year,
    fxDate: fx.date,
    countryCount: catalog.countries.length,
    corridorPages: catalog.corridorPages.length,
  });

  console.log(
    `RemitMap data ready: ${catalog.countries.length} countries, world ${wb.world.year} $${(wb.world.value / 1e9).toFixed(0)}B, FX ${fx.date}${usedFallback ? " (fallback)" : ""}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
