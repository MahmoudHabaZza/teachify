/**
 * Extracts Arabic UI literals from the web source so they can be translated
 * into the runtime dictionary used by LocaleApplier.
 *
 * Usage: node scripts/extract-ui-strings.mjs
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "src");
const OUT_DIR = path.resolve(process.cwd(), ".i18n", "chunks");
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
const CHUNK_SIZE = 200;

const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      walk(full);
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry.name)) continue;
    if (/\.(test|spec)\.(ts|tsx)$/.test(entry.name)) continue;
    if (full.includes(`${path.sep}i18n${path.sep}`) || full.includes(`${path.sep}messages${path.sep}`)) continue;
    files.push(full);
  }
}
walk(ROOT);

function normalize(value) {
  return value
    .replace(/\\n/g, " ")
    .replace(/\\t/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

const found = new Set();

for (const file of files) {
  const source = fs.readFileSync(file, "utf8");

  // Quoted/template literals.
  const literalPattern = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;
  for (const match of source.matchAll(literalPattern)) {
    const raw = match[2];
    if (!ARABIC.test(raw)) continue;
    const value = normalize(raw);
    if (value.length > 1 && !value.startsWith("/") && !value.includes("${")) found.add(value);
  }

  // JSX text nodes.
  const jsxTextPattern = />([^<>{}]*[\u0600-\u06FF][^<>{}]*)</g;
  for (const match of source.matchAll(jsxTextPattern)) {
    const value = normalize(match[1]);
    if (value.length > 1) found.add(value);
  }
}

const strings = [...found].sort((a, b) => a.localeCompare(b, "ar"));
fs.mkdirSync(OUT_DIR, { recursive: true });

// Fresh run: remove previous chunks.
for (const name of fs.readdirSync(OUT_DIR)) {
  if (/^chunk-\d+\.json$/.test(name)) fs.unlinkSync(path.join(OUT_DIR, name));
}

const chunks = [];
for (let i = 0; i < strings.length; i += CHUNK_SIZE) {
  chunks.push(strings.slice(i, i + CHUNK_SIZE));
}
chunks.forEach((chunk, index) => {
  const file = path.join(OUT_DIR, `chunk-${String(index + 1).padStart(2, "0")}.json`);
  fs.writeFileSync(file, `${JSON.stringify(chunk, null, 2)}\n`, "utf8");
});

console.log(`Extracted ${strings.length} unique Arabic literals into ${chunks.length} chunks.`);
