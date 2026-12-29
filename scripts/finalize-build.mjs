import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist");
const index = path.join(dist, "sitemap-index.xml");
if (fs.existsSync(index)) {
  fs.copyFileSync(index, path.join(dist, "sitemap.xml"));
}
