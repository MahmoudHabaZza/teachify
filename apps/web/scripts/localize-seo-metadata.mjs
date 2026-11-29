/** Passes the active locale to buildSeoMetadata in public page metadata. */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "src", "app");
const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith(".tsx")) files.push(full);
  }
}
walk(ROOT);

let changed = 0;
for (const file of files) {
  let source = fs.readFileSync(file, "utf8");
  if (!source.includes("buildSeoMetadata(")) continue;

  if (!source.includes('from "next-intl/server"')) {
    // Insert after the first import statement.
    source = source.replace(/^(import [^\r\n]+;)\r?\n/m, (match, statement) => `${statement}\nimport { getLocale } from "next-intl/server";\n`);
  }

  const updated = source.replace(
    /(buildSeoMetadata\([\s\S]*?\r?\n\s*tenant,\r?\n\s*origin),(\s*\r?\n\s*\);)/g,
    "$1, await getLocale()$2",
  );

  if (updated !== source) {
    fs.writeFileSync(file, updated, "utf8");
    changed += 1;
  }
}

console.log(`Localized SEO metadata calls in ${changed} files.`);
