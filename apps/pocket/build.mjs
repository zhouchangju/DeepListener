import { transform } from "lightningcss-wasm";
import { build } from "esbuild";
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist");
await build({
  entryPoints: ["src/app.tsx"],
  outfile: "dist/app.js",
  bundle: true,
  minify: true,
  jsx: "automatic",
  target: "chrome105",
  loader: { ".module.css": "local-css" },
  define: { "process.env.NODE_ENV": '"production"' },
});
// esbuild leaves OKLCH inside CSS variables unchanged. Ship sRGB fallbacks for older WebViews.
const css = "dist/app.css";
writeFileSync(css, transform({
  filename: css,
  code: readFileSync(css),
  targets: { chrome: 105 << 16 },
  minify: true,
}).code);

const files = [
  "index.html",
  "app.js",
  "app.css",
  "manifest.webmanifest",
  "icon-192.png",
  "icon-512.png",
];
for (const name of files) {
  if (!name.startsWith("app."))
    copyFileSync(name.endsWith(".png") ? "../../public/" + name : name, "dist/" + name);
}
const hash = createHash("sha256");
for (const name of files) hash.update(readFileSync("dist/" + name));
writeFileSync(
  "dist/sw.js",
  readFileSync("sw.js", "utf8")
    .replace("__BUILD__", hash.digest("hex").slice(0, 16))
    .replace(JSON.stringify("__ASSETS__"), JSON.stringify(files)),
);
