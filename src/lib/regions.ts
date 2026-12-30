export type RegionId = "asia" | "africa" | "americas" | "europe" | "oceania";

export type RegionDef = {
  id: RegionId;
  label: string;
  color: string;
  rotate: [number, number, number];
};

export const REGIONS: RegionDef[] = [
  { id: "asia", label: "Asia", color: "#10B981", rotate: [-90, -22, 0] },
  { id: "africa", label: "Africa", color: "#34D399", rotate: [-20, -8, 0] },
  { id: "americas", label: "Americas", color: "#2DD4BF", rotate: [78, -12, 0] },
  { id: "europe", label: "Europe", color: "#6EE7B7", rotate: [-15, -48, 0] },
  { id: "oceania", label: "Oceania", color: "#A7F3D0", rotate: [-150, -18, 0] },
];

const ISO_REGION: Record<string, RegionId> = {
  AF: "asia", AM: "asia", AZ: "asia", BD: "asia", BT: "asia", KH: "asia", CN: "asia", CY: "asia",
  GE: "asia", HK: "asia", IN: "asia", ID: "asia", IR: "asia", IQ: "asia", IL: "asia", JP: "asia",
  JO: "asia", KZ: "asia", KP: "asia", KR: "asia", KW: "asia", LA: "asia", LB: "asia", MY: "asia",
  MN: "asia", MM: "asia", NP: "asia", OM: "asia", PK: "asia", PS: "asia", PH: "asia", QA: "asia",
  SA: "asia", SG: "asia", LK: "asia", SY: "asia", TW: "asia", TJ: "asia", TH: "asia", TL: "asia",
  TR: "asia", TM: "asia", AE: "asia", UZ: "asia", VN: "asia", YE: "asia",
  DZ: "africa", AO: "africa", BW: "africa", BF: "africa", BI: "africa", CM: "africa", CF: "africa",
  TD: "africa", CD: "africa", CG: "africa", CI: "africa", EG: "africa", GQ: "africa", ER: "africa",
  ET: "africa", GA: "africa", GM: "africa", GH: "africa", GN: "africa", GW: "africa", KE: "africa",
  LS: "africa", LR: "africa", LY: "africa", MG: "africa", MW: "africa", ML: "africa", MR: "africa",
  MA: "africa", MZ: "africa", NA: "africa", NE: "africa", NG: "africa", RW: "africa", SN: "africa",
  SL: "africa", SO: "africa", ZA: "africa", SS: "africa", SD: "africa", TZ: "africa", TG: "africa",
  TN: "africa", UG: "africa", EH: "africa", ZM: "africa", ZW: "africa",
  AI: "americas", AR: "americas", BO: "americas", BR: "americas", CA: "americas", CL: "americas",
  CO: "americas", CR: "americas", CU: "americas", DO: "americas", EC: "americas", SV: "americas",
  FK: "americas", GL: "americas", GT: "americas", GY: "americas", HT: "americas", HN: "americas",
  JM: "americas", MX: "americas", MS: "americas", NI: "americas", PA: "americas", PE: "americas",
  SR: "americas", TT: "americas", US: "americas", UY: "americas", VE: "americas",
  AL: "europe", AT: "europe", BY: "europe", BE: "europe", BA: "europe", BG: "europe", HR: "europe",
  CZ: "europe", DK: "europe", EE: "europe", FI: "europe", FR: "europe", DE: "europe", GR: "europe",
  HU: "europe", IS: "europe", IE: "europe", IT: "europe", XK: "europe", LV: "europe", LI: "europe",
  LT: "europe", LU: "europe", MD: "europe", ME: "europe", NL: "europe", MK: "europe", NO: "europe",
  PL: "europe", PT: "europe", RO: "europe", RU: "europe", RS: "europe", SK: "europe", SI: "europe",
  ES: "europe", SE: "europe", CH: "europe", UA: "europe", GB: "europe",
  AU: "oceania", FJ: "oceania", NC: "oceania", NZ: "oceania", PG: "oceania", WS: "oceania",
  SB: "oceania", VU: "oceania",
};

export function regionForIso(iso2: string | undefined): RegionId {
  if (!iso2) return "asia";
  return ISO_REGION[iso2.toUpperCase()] || "asia";
}

export function regionDef(id: RegionId): RegionDef {
  return REGIONS.find((region) => region.id === id) || REGIONS[0];
}
