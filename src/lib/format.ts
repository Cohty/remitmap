export function formatUsdCompact(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Not available";
  const abs = Math.abs(value);
  if (abs >= 1e12) return `$${(value / 1e12).toFixed(1)}T`;
  if (abs >= 1e9) return `$${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `$${(value / 1e6).toFixed(0)}M`;
  return `$${Math.round(value).toLocaleString("en-US")}`;
}

export function formatWorldTotal(value: number): string {
  return `$${Math.round(value / 1e9)}B`;
}

export function formatFee(fee: number): string {
  return fee === 0 ? "Free" : `$${fee.toFixed(2)}`;
}

export function formatPct(value: number): string {
  return `${value.toFixed(2)}%`;
}

export function formatFxMargin(value: number): string {
  return value === 0 ? "0.00%" : `+${value.toFixed(2)}%`;
}

export function formatRecipient(value: number, currency: string): string {
  const digits = value >= 1000 ? 0 : 2;
  return `${value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits === 0 ? 0 : 2 })} ${currency}`;
}

export function formatRate(rate: number): string {
  if (rate >= 10) return rate.toFixed(2);
  if (rate >= 1) return rate.toFixed(3);
  return rate.toFixed(4);
}

export function formatDateLabel(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function storedBillions(value: number | undefined): string {
  if (value == null) return "Stored estimate";
  return `Stored estimate $${value}B`;
}
