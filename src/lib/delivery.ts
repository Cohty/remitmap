export type DeliveryRank = {
  label: string;
  key: number;
  rule: string;
};

const VAGUE_KEYS: Record<string, number> = {
  instant: -3,
  minutes: 45,
  "same day": 12 * 60,
  varies: 1_000_000,
};

function unitMinutes(unit: string) {
  if (unit.startsWith("day")) return 24 * 60;
  if (unit.startsWith("hr") || unit.startsWith("hour")) return 60;
  return 1;
}

export function deliveryRank(label: string): DeliveryRank {
  const raw = label.trim();
  const text = raw.toLowerCase();
  if (text in VAGUE_KEYS) {
    return { label: raw, key: VAGUE_KEYS[text], rule: "vague label kept as written" };
  }
  if (text.startsWith("<") && /\d/.test(text)) {
    const value = Number(text.match(/(\d+(?:\.\d+)?)/)?.[1] || 1);
    const unit = text.match(/(day|hr|hour|min)/)?.[1] || "min";
    return { label: raw, key: value * unitMinutes(unit) - 0.1, rule: "less-than bound" };
  }
  const range = text.match(/instant\s+to\s+(\d+(?:\.\d+)?)\s*(day|days|hr|hrs|hour|hours|min|mins|minute|minutes)/);
  if (range) {
    return {
      label: raw,
      key: Number(range[1]) * unitMinutes(range[2]),
      rule: "vague start ranked by the numeric end",
    };
  }
  const numeric = text.match(/(\d+(?:\.\d+)?)(?:\s*to\s*\d+(?:\.\d+)?)?\s*(day|days|hr|hrs|hour|hours|min|mins|minute|minutes)/);
  if (numeric) {
    return {
      label: raw,
      key: Number(numeric[1]) * unitMinutes(numeric[2]),
      rule: "lower bound of the labeled range",
    };
  }
  return { label: raw, key: 1_000_000, rule: "unparsed label ranked last" };
}

export function compareDelivery(a: string, b: string) {
  return deliveryRank(a).key - deliveryRank(b).key || a.localeCompare(b);
}
