/**
 * Extracts Arabic literals returned by the Laravel API so the web runtime
 * dictionary can translate server messages shown in toasts/forms.
 *
 * Usage: node scripts/extract-api-ui-strings.mjs
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "..", "api", "app");
const OUT_DIR = path.resolve(process.cwd(), ".i18n", "chunks");
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
const CHUNK_SIZE = 200;

const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "vendor" || entry.name === "storage") continue;
      walk(full);
      continue;
    }
    if (entry.name.endsWith(".php")) files.push(full);
  }
}
walk(ROOT);

const found = new Set();
for (const file of files) {
  const source = fs.readFileSync(file, "utf8");
  for (const match of source.matchAll(/(["'])((?:\\.|(?!\1)[^\\])*)\1/g)) {
    const raw = match[2];
    if (!ARABIC.test(raw)) continue;
    const value = raw
      .replace(/\\n/g, " ")
      .replace(/\\'/g, "'")
      .replace(/\\"/g, '"')
      .replace(/\s+/g, " ")
      .trim();
    if (value.length > 1 && !value.includes("$")) found.add(value);
  }
}

const strings = [...found].sort((a, b) => a.localeCompare(b, "ar"));
fs.mkdirSync(OUT_DIR, { recursive: true });
const existing = fs.readdirSync(OUT_DIR).filter((name) => /^chunk-\d+\.json$/.test(name));
const start = existing.length + 1;

for (let i = 0; i < strings.length; i += CHUNK_SIZE) {
  const index = start + i / CHUNK_SIZE;
  const file = path.join(OUT_DIR, `chunk-${String(index).padStart(2, "0")}.json`);
  fs.writeFileSync(file, `${JSON.stringify(strings.slice(i, i + CHUNK_SIZE), null, 2)}\n`, "utf8");
}

console.log(`Extracted ${strings.length} API literals into ${Math.ceil(strings.length / CHUNK_SIZE)} chunks starting at ${start}.`);
