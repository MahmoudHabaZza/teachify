/**
 * Merges translated chunks and the base message catalogs into the runtime
 * Arabic -> English dictionary consumed by LocaleApplier.
 *
 * Usage: node scripts/merge-ui-dictionary.mjs
 */
import fs from "node:fs";
import path from "node:path";

const CHUNKS_DIR = path.resolve(process.cwd(), ".i18n", "chunks");
const MESSAGES_DIR = path.resolve(process.cwd(), "src", "messages");
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

function normalize(value) {
  return value.replace(/…/g, "...").replace(/\s+/g, " ").trim();
}

function flatten(object, prefix = "", target = {}) {
  for (const [key, value] of Object.entries(object)) {
    const next = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) flatten(value, next, target);
    else if (typeof value === "string") target[next] = value;
  }
  return target;
}

const chunkFiles = fs
  .readdirSync(CHUNKS_DIR)
  .filter((name) => /^chunk-\d+(?:-\d+)?\.translated\.json$/.test(name))
  .sort();

const dictionary = {};
for (const file of chunkFiles) {
  const source = JSON.parse(fs.readFileSync(path.join(CHUNKS_DIR, file), "utf8"));
  for (const [key, value] of Object.entries(source)) {
    if (typeof value !== "string" || !value.trim()) continue;
    dictionary[normalize(key)] = value;
  }
}

const ar = flatten(JSON.parse(fs.readFileSync(path.join(MESSAGES_DIR, "ar.json"), "utf8")));
const en = flatten(JSON.parse(fs.readFileSync(path.join(MESSAGES_DIR, "en.json"), "utf8")));
for (const [key, arabicValue] of Object.entries(ar)) {
  const englishValue = en[key];
  if (!englishValue) continue;
  const normalized = normalize(arabicValue);
  if (!dictionary[normalized]) dictionary[normalized] = englishValue;
}

const remainingArabic = Object.entries(dictionary).filter(([, value]) => ARABIC.test(value));
if (remainingArabic.length) {
  console.warn(`Warning: ${remainingArabic.length} dictionary values still contain Arabic text.`);
  for (const [key, value] of remainingArabic.slice(0, 10)) {
    console.warn(`  ${key} -> ${value}`);
  }
}

const output = path.join(MESSAGES_DIR, "ui-dictionary.json");
fs.writeFileSync(output, `${JSON.stringify(dictionary, null, 2)}\n`, "utf8");
console.log(`Wrote ${Object.keys(dictionary).length} translations from ${chunkFiles.length} chunks to ui-dictionary.json.`);
