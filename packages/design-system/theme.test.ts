import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import postcss from "postcss";

const read = (file: string) => readFileSync(file, "utf8");
const palette =
  /\b(?:bg|text|border|fill|stroke|ring|shadow|outline|decoration|from|via|to)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+\b/;
const literal = /(?<![\w/])#[\da-f]{3,4}(?:[\da-f]{2}){0,2}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/i;

test("application UI uses shared colors and never shadows theme tokens", () => {
  const issues: string[] = [];
  const tokens = new Set<string>();
  const uses = new Set<string>();
  for (const dir of [
    "packages/design-system",
    "src/app",
    "src/components",
    "apps/pocket/src",
    "packages",
    "src/lib",
  ]) {
    for (const raw of readdirSync(dir, { recursive: true, encoding: "utf8" })) {
      const name = raw.replaceAll("\\", "/");
      if (/(^|\/)(node_modules|dist|design-system)\//.test(name) || name.includes(".test.")) continue;
      const file = posix.join(dir, name);
      if (name.endsWith(".css")) {
        const theme = /^packages\/design-system\/(themes|tokens)\//.test(file);
        const sheet = postcss.parse(read(file), { from: file });
        if (file.endsWith(".module.css")) {
          sheet.walkRules((rule) => {
            if (/\.primary\b|:global\(\.dark\)/.test(rule.selector)) {
              issues.push(`${file}:${rule.source?.start?.line} use shared controls and theme`);
            }
          });
        }
        sheet.walkDecls((decl) => {
          if (theme && decl.prop.startsWith("--")) tokens.add(decl.prop);
          if (
            !theme &&
            (tokens.has(decl.prop) ||
              literal.test(decl.value) ||
              (decl.prop === "border-radius" && /\d(?:px|rem)\b/.test(decl.value)))
          ) {
            issues.push(`${file}:${decl.source?.start?.line} ${decl.prop}`);
          }
          if (file !== "src/app/globals.css") {
            for (const match of decl.value.matchAll(/var\((--[\w-]+)/g)) uses.add(match[1]);
          }
        });
      } else if (
        name.endsWith(".tsx") ||
        (name.endsWith(".ts") && dir !== "src/lib") ||
        file.endsWith("/domain-constants.ts")
      ) {
        read(file)
          .split("\n")
          .forEach((line, i) => {
            const userInk =
              file.endsWith("/rich-text/RichTextToolbar.tsx") && /(?:\bc: |color\.c !== )"#/.test(line);
            if (palette.test(line) || (!userInk && literal.test(line))) issues.push(`${file}:${i + 1}`);
          });
      }
    }
  }
  assert.deepEqual(issues, []);
  assert.deepEqual(
    [...uses].filter((token) => !tokens.has(token)),
    [],
  );
});
