import type { APIRoute } from "astro";
import catalog from "../data/catalog.json";
import worldbank from "../data/worldbank.json";
import fx from "../data/fx.json";

export const GET: APIRoute = () => {
  const worldBillions = Math.round(worldbank.world.value / 1e9);
  const supported = catalog.corridorPages.filter(
    (page) => page.from === "United States" && catalog.dedicatedDestinations.includes(page.to),
  );
  const lines = [
    "# RemitMap",
    "",
    "> Compare stored remittance transfer costs and World Bank remittance flows.",
    "",
    `RemitMap ranks providers by total cost using modeled historical fee and margin estimates for a $${catalog.benchmark.amountUsd} transfer. These figures are not verified live or directly sourced World Bank RPW quotes.`,
    "Telcoin rows use a separate modeled fee calculation and are not attributed to World Bank RPW.",
    "Provider fees, FX margins, and delivery availability are indicative and non-live. Confirm them on the provider site before sending.",
    `ECB mid-market rates via Frankfurter are dated ${fx.date}. Currencies outside the ECB file use their own stored source and date.`,
    `World Bank personal remittances received were about $${worldBillions} billion in ${worldbank.world.year}.`,
    "",
    "## Key pages",
    "- https://remitmap.com/",
    "- https://remitmap.com/methodology",
    "- https://remitmap.com/corridors",
    ...catalog.corridorPages.map((page) => `- https://remitmap.com${page.href}`),
    "",
    "## Supported ranked corridors",
    ...supported.map((page) => `- ${page.from} to ${page.to}: https://remitmap.com${page.href}`),
    "",
    "## Notes",
    "- Fees are modeled historical estimates, not live quotes.",
    "- Ranked prices are shown only for United States origin corridors with a dedicated stored provider table.",
    "- Other corridors hide ranked prices rather than presenting illustrative default fees as quotes.",
    "- Corridor volumes on the map are earlier stored estimates.",
    "- Provider links are not affiliate links.",
    "",
  ];

  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
