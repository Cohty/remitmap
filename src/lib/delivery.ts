export type DeliveryRank = {
  label: string;
  key: number;
  rule: string;
};

const INSTANT_KEY = -3;
const MINUTES_VAGUE_KEY = 59.5;
const SAME_DAY_KEY = 24 * 60 - 0.5;
const LAST_KEY = 1_000_000;

function unitMinutes(unit: string) {
  if (unit.startsWith("day")) return 24 * 60;
  if (unit.startsWith("hr") || unit.startsWith("hour")) return 60;
  return 1;
}

export function deliveryRank(label: string): DeliveryRank {
  const raw = label.trim();
  const text = raw.toLowerCase();
  switch (text) {
    case "instant":
      return { label: raw, key: INSTANT_KEY, rule: "vague Instant ranks first and stays labeled Instant" };
    case "minutes":
      return {
        label: raw,
        key: MINUTES_VAGUE_KEY,
        rule: "vague Minutes stays labeled Minutes and ranks after parsed labels under 1 hour, before 1 hour",
      };
    case "same day":
      return {
        label: raw,
        key: SAME_DAY_KEY,
        rule: "vague Same day stays labeled Same day and ranks after parsed labels under 1 day, before 1 day",
      };
    case "varies":
      return { label: raw, key: LAST_KEY, rule: "vague Varies stays labeled Varies and ranks last" };
    default:
      break;
  }
  if (text.startsWith("<") && /\d/.test(text)) {
    const value = Number(text.match(/(\d+(?:\.\d+)?)/)?.[1] || 1);
    const unit = text.match(/(day|hr|hour|min)/)?.[1] || "min";
    return { label: raw, key: value * unitMinutes(unit) - 0.1, rule: "less-than bound" };
  }
  const instantRange = text.match(
    /^instant\s+to\s+(\d+(?:\.\d+)?)\s*(day|days|hr|hrs|hour|hours|min|mins|minute|minutes)$/,
  );
  if (instantRange) {
    return { label: raw, key: INSTANT_KEY, rule: "range lower bound is Instant" };
  }
  const numeric = text.match(
    /(\d+(?:\.\d+)?)(?:\s*to\s*\d+(?:\.\d+)?)?\s*(day|days|hr|hrs|hour|hours|min|mins|minute|minutes)/,
  );
  if (numeric) {
    return {
      label: raw,
      key: Number(numeric[1]) * unitMinutes(numeric[2]),
      rule: "lower bound of the labeled range",
    };
  }
  return { label: raw, key: LAST_KEY, rule: "unparsed label ranked last" };
}

export function compareDelivery(a: string, b: string) {
  return deliveryRank(a).key - deliveryRank(b).key || a.localeCompare(b);
}
