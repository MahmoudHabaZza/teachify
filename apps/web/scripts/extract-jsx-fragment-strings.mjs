/**
 * Extracts Arabic JSX text nodes that sit next to expressions
 * (e.g. `{SITE_NAME} — Arabic copy`). These are missed by the literal-based
 * extractor and are translated as their own dictionary entries.
 *
 * Usage: node scripts/extract-jsx-fragment-strings.mjs
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const ROOT = path.resolve(process.cwd(), "src");
const OUT_DIR = path.resolve(process.cwd(), ".i18n", "chunks");
const DICTIONARY = path.resolve(process.cwd(), "src", "messages", "ui-dictionary.json");
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;
const CHUNK_SIZE = 200;
const CHUNK_NUMBER = 38;

function normalize(value) {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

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

const dictionary = JSON.parse(fs.readFileSync(DICTIONARY, "utf8"));
const known = new Set(Object.keys(dictionary).map((key) => normalize(key)));
const found = new Set();

for (const file of files) {
  const source = fs.readFileSync(file, "utf8");
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const visit = (node) => {
    if (ts.isJsxText(node)) {
      const value = normalize(node.text);
      if (ARABIC.test(value) && value.length > 1 && !known.has(value)) found.add(value);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
}

const strings = [...found].sort((a, b) => a.localeCompare(b, "ar"));
fs.mkdirSync(OUT_DIR, { recursive: true });
const chunks = [];
for (let i = 0; i < strings.length; i += CHUNK_SIZE) chunks.push(strings.slice(i, i + CHUNK_SIZE));

for (const name of fs.readdirSync(OUT_DIR)) {
  if (/^chunk-38(?:-\d+)?\.json$/.test(name)) fs.unlinkSync(path.join(OUT_DIR, name));
}

chunks.forEach((chunk, index) => {
  const suffix = chunks.length === 1 ? "" : `-${index + 1}`;
  const file = path.join(OUT_DIR, `chunk-${CHUNK_NUMBER}${suffix}.json`);
  fs.writeFileSync(file, `${JSON.stringify(chunk, null, 2)}\n`, "utf8");
});

console.log(`Extracted ${strings.length} missing JSX text nodes into ${chunks.length} chunks.`);
