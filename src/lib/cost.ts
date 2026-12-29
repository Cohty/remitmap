export type ProviderRow = {
  name: string;
  feeUsd: number;
  fxPct: number;
  delivery: string;
  type: string;
  url: string;
  note: string;
  mnoPartner?: boolean;
  origin?: string | null;
  destination?: string | null;
  corridor?: string;
  benchmarkPeriod?: string;
  benchmarkSource?: string;
  benchmarkAmountUsd?: number;
  rpwVerified?: boolean;
  illustrative?: boolean;
};

export type RankedProvider = ProviderRow & {
  totalCostPct: number;
  recipientGets: number | null;
};

export function totalCostPct(feeUsd: number, fxPct: number, amount: number): number {
  return (feeUsd / amount) * 100 + fxPct;
}

export function recipientAmount(
  amount: number,
  feeUsd: number,
  fxPct: number,
  midRate: number | null,
  currency: string,
): number | null {
  const sendable = amount - feeUsd;
  if (sendable <= 0) return 0;
  if (currency === "USD") return sendable;
  if (midRate == null || !Number.isFinite(midRate)) return null;
  return sendable * midRate * (1 - fxPct / 100);
}

export function rankProviders(
  rows: ProviderRow[],
  amount: number,
  midRate: number | null,
  currency: string,
): RankedProvider[] {
  return rows
    .map((row) => ({
      ...row,
      totalCostPct: totalCostPct(row.feeUsd, row.fxPct, amount),
      recipientGets: recipientAmount(amount, row.feeUsd, row.fxPct, midRate, currency),
    }))
    .sort((a, b) => a.totalCostPct - b.totalCostPct || a.name.localeCompare(b.name));
}
