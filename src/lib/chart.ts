export function chartMaxCost(values: number[]) {
  return Math.max(...values.filter((value) => Number.isFinite(value)), 0.01);
}

export function chartBarHeightPct(totalCostPct: number, maxCostPct: number) {
  if (!Number.isFinite(totalCostPct) || totalCostPct <= 0) return 0;
  return (totalCostPct / chartMaxCost([maxCostPct])) * 100;
}
