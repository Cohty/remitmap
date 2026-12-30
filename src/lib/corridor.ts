import { rankProviders, type ProviderRow, type RankedProvider } from "./cost";
import { formatDateLabel, formatRate } from "./format";

export type FxFile = {
  date: string;
  rates: Record<string, number>;
  sources: Record<string, string>;
  dates?: Record<string, string>;
};

export type CatalogFile = {
  countries: { name: string; iso2: string; currency: string }[];
  currencies: Record<string, string>;
  providers: Record<string, ProviderRow[]>;
  dedicatedDestinations: string[];
};

export type CorridorComparison = {
  supported: boolean;
  illustrative: boolean;
  origin: string;
  destination: string;
  currency: string;
  rate: number | null;
  fxSource: string;
  fxDate: string;
  rows: RankedProvider[];
  reason: string;
};

export const BENCHMARK_ORIGIN = "United States";
export const MIN_AMOUNT = 1;
export const MAX_AMOUNT = 1_000_000;
export const DEFAULT_AMOUNT = 200;

export function clampAmount(value: unknown): number {
  const amount = typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isFinite(amount) || amount <= 0) return DEFAULT_AMOUNT;
  return Math.min(MAX_AMOUNT, Math.max(MIN_AMOUNT, amount));
}

export function resolveCountry(
  value: unknown,
  countries: { name: string; iso2: string }[],
): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  const byIso = countries.find((country) => country.iso2 === upper);
  if (byIso) return byIso.name;
  const byName = countries.find((country) => country.name.toLowerCase() === raw.toLowerCase());
  return byName?.name ?? null;
}

export function resolveView(value: unknown): "flat" | "globe" {
  return String(value ?? "").toLowerCase() === "flat" ? "flat" : "globe";
}

export function fxQuote(fx: FxFile, currency: string) {
  if (currency === "USD") {
    return { rate: 1, source: "No conversion", date: fx.date };
  }
  const rate = fx.rates[currency];
  const source = fx.sources[currency] || "Rate unavailable";
  const date = fx.dates?.[currency] || fx.date;
  return {
    rate: rate ?? null,
    source,
    date,
  };
}

export function rowCitation(row: { name: string }, origin: string, destination: string): string {
  if (row.name === "Telcoin") {
    return "Modeled Telcoin fee calculation, not a World Bank RPW record. Indicative and non-live.";
  }
  return `Modeled historical estimate · ${origin} to ${destination} · stored Q1 2025 figures, not a verified RPW source record.`;
}

export function indicativeNote(): string {
  return "Provider fees, FX margins, and delivery availability are indicative, non-live estimates. Confirm the current fee, margin, and delivery option on the provider site before sending.";
}

export function fxSourceLine(fx: FxFile, currency: string): string {
  const quote = fxQuote(fx, currency);
  if (quote.rate == null) return `Mid-market rate for ${currency} is unavailable.`;
  if (currency === "USD") return "Destination currency is USD, so no FX conversion is applied.";
  return `Latest reference FX (USD): 1 USD = ${formatRate(quote.rate)} ${currency} (${quote.source}, ${formatDateLabel(quote.date)}). This is a dated snapshot, not a live feed.`;
}

export function compareCorridor(
  catalog: CatalogFile,
  fx: FxFile,
  origin: string,
  destination: string,
  amount: number,
): CorridorComparison {
  const currency = catalog.currencies[destination] || "USD";
  const quote = fxQuote(fx, currency);
  const dedicated = catalog.dedicatedDestinations.includes(destination);
  const supported = origin === BENCHMARK_ORIGIN && dedicated;
  const rows = supported ? catalog.providers[destination] || [] : [];
  const reason = supported
    ? `Modeled historical estimates for ${origin} to ${destination}, based on stored Q1 2025 figures for a $200 transfer. These are not verified live quotes and are not attached to an individual World Bank RPW source record.`
    : origin !== BENCHMARK_ORIGIN
      ? `No stored provider estimate is available for ${origin} to ${destination}. Ranked prices are hidden because the stored file covers United States origin corridors only.`
      : `No dedicated stored provider estimate is available for ${origin} to ${destination}. Ranked prices are hidden rather than showing illustrative default fees as a corridor quote.`;

  return {
    supported,
    illustrative: !supported,
    origin,
    destination,
    currency,
    rate: quote.rate,
    fxSource: quote.source,
    fxDate: quote.date,
    rows: supported
      ? rankProviders(rows, amount, quote.rate, currency).filter(
          (row) => row.feeUsd < amount && row.recipientGets != null && row.recipientGets > 0,
        )
      : [],
    reason,
  };
}
