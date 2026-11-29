/**
 * Converts physical Tailwind utilities into logical ones so the same markup
 * mirrors automatically when <html dir="ltr"> is used for English.
 *
 * Usage: node scripts/localize-direction-classes.mjs
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "src");

const replacements = [
  [/(?<![A-Za-z0-9_-])text-right\b/g, "text-start"],
  [/(?<![A-Za-z0-9_-])([a-z]+:)?mr-/g, "$1me-"],
  [/(?<![A-Za-z0-9_-])([a-z]+:)?ml-/g, "$1ms-"],
  [/(?<![A-Za-z0-9_-])([a-z]+:)?pr-/g, "$1pe-"],
  [/(?<![A-Za-z0-9_-])([a-z]+:)?pl-/g, "$1ps-"],
  [/(?<![A-Za-z0-9_-])([a-z]+:)?border-l(?=-|\b)/g, "$1border-s"],
  [/(?<![A-Za-z0-9_-])([a-z]+:)?border-r(?=-|\b)/g, "$1border-e"],
  [/(?<![A-Za-z0-9_-])([a-z]+:)?rounded-l-/g, "$1rounded-s-"],
  [/(?<![A-Za-z0-9_-])([a-z]+:)?rounded-r-/g, "$1rounded-e-"],
  [/(?<![A-Za-z0-9_-])([a-z]+:)?origin-left\b/g, "$1origin-start"],
  [/(?<![A-Za-z0-9_-])([a-z]+:)?origin-right\b/g, "$1origin-end"],
  [/(?<![A-Za-z0-9_-])(-?)left-/g, "$1start-"],
  [/(?<![A-Za-z0-9_-])(-?)right-/g, "$1end-"],
];

const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    if (/\.(ts|tsx|css)$/.test(entry.name)) files.push(full);
  }
}
walk(ROOT);

let changed = 0;
for (const file of files) {
  const before = fs.readFileSync(file, "utf8");
  let after = before;
  for (const [pattern, replacement] of replacements) {
    after = after.replace(pattern, replacement);
  }
  if (after !== before) {
    fs.writeFileSync(file, after, "utf8");
    changed += 1;
  }
}

console.log(`Localized direction utilities in ${changed} files.`);
