import catalog from "../data/catalog.json";
import fx from "../data/fx.json";
import { compareCorridor, type CatalogFile, type FxFile } from "./corridor";

export function rankedFor(destination: string, amount = 200, origin = "United States") {
  return compareCorridor(catalog as CatalogFile, fx as FxFile, origin, destination, amount);
}

export function currencyFor(destination: string): string {
  return (catalog.currencies as Record<string, string>)[destination] || "USD";
}
