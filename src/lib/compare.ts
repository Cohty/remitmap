import catalog from "../data/catalog.json";
import fx from "../data/fx.json";
import { rankProviders, type ProviderRow } from "./cost";

export function providersFor(destination: string): { rows: ProviderRow[]; fallback: boolean } {
  const dedicated = (catalog.providers as Record<string, ProviderRow[]>)[destination];
  if (dedicated) return { rows: dedicated, fallback: false };
  return { rows: (catalog.providers as Record<string, ProviderRow[]>).default, fallback: true };
}

export function currencyFor(destination: string): string {
  return (catalog.currencies as Record<string, string>)[destination] || "USD";
}

export function rateFor(destination: string): number | null {
  const currency = currencyFor(destination);
  if (currency === "USD") return 1;
  const rate = (fx.rates as Record<string, number>)[currency];
  return rate ?? null;
}

export function rankedFor(destination: string, amount = 200) {
  const { rows, fallback } = providersFor(destination);
  return {
    fallback,
    currency: currencyFor(destination),
    rate: rateFor(destination),
    rows: rankProviders(rows, amount, rateFor(destination), currencyFor(destination)),
  };
}
