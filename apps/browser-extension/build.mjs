import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
const root = new URL("./", import.meta.url);
const dist = new URL("dist/", root);
await mkdir(dist, { recursive: true });
await build({
  entryPoints: ["background", "content", "popup"].map(name => fileURLToPath(new URL("src/" + name + ".ts", root))),
  outdir: fileURLToPath(dist), bundle: true, format: "iife", target: ["chrome120", "firefox128"],
});
await Promise.all(["manifest.json","popup.html","popup.css"].map(name => cp(new URL(name, root), new URL(name, dist))));

const firefox = new URL("firefox/", dist);
await mkdir(firefox, { recursive: true });
const manifest = JSON.parse(await readFile(new URL("manifest.json", root), "utf8"));
manifest.background = { scripts: ["background.js"] };
manifest.browser_specific_settings = { gecko: {
  id: "popquiz-bridge@popquiz.local",
  strict_min_version: "128.0",
  data_collection_permissions: { required: ["personallyIdentifyingInfo", "websiteContent"], optional: [] },
} };
await writeFile(new URL("manifest.json", firefox), JSON.stringify(manifest, null, 2));
await Promise.all(["background.js","content.js","popup.js","popup.html","popup.css"].map(name => cp(new URL(name, dist), new URL(name, firefox))));
