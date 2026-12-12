#!/usr/bin/env node
/**
 * normalize-content.mjs
 * ---------------------------------------------------------------------
 * Pre-build pass over content/posts/*.md and content/repo-only/*.md that
 * reflows Obsidian-style `$$ ... $$` math so it parses cleanly with
 * remark-math.
 *
 * Why a separate script instead of an Astro/remark plugin?
 *   - remark-math runs on the AST, but the bug we're fixing happens at
 *     the parser level: mid-paragraph `$$` is parsed as inline math and
 *     swallows the rest of the document. Patching the AST after-the-
 *     fact means re-running the parser, which is brittle.
 *   - A simple file-level pass is idempotent — running it twice on the
 *     same file leaves it byte-identical the second time.
 *   - The same logic should be reusable from the sync script if we
 *     ever want to normalise during sync rather than at build time.
 *
 * Idempotence: every well-formed `$$\n<body>\n$$\n\n` block is left
 * alone. We only rewrite when an opening `$$` sits mid-line, when the
 * body lives on the same line as either delimiter, or when the block
 * has no surrounding blank lines.
 */
import { readdir, readFile, writeFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { fixObsidianMath } from "../src/plugins/remark-obsidian-math.mjs";
import { fixImageUrls } from "../src/plugins/normalize-image-urls.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// Both folders feed the post collection (see src/content.config.ts).
const CONTENT_DIRS = ["posts", "repo-only"].map((d) => join(ROOT, "content", d));

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      files.push(...(await walk(p)));
    } else if (e.isFile() && e.name.endsWith(".md")) {
      files.push(p);
    }
  }
  return files;
}

// A content root may legitimately be absent (repo-only/ only exists once
// something is authored there). Only ENOENT is tolerated; permission or
// I/O errors from stat/readdir must surface instead of looking like "no posts".
async function collect(dir) {
  let s;
  try {
    s = await stat(dir);
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
  return s.isDirectory() ? walk(dir) : [];
}

async function main() {
  const files = (await Promise.all(CONTENT_DIRS.map(collect))).flat();
  if (files.length === 0) {
    console.log("[normalize-content] no posts found, skipping.");
    return;
  }

  let touched = 0;
  for (const file of files) {
    const before = await readFile(file, "utf8");
    // Order matters: math reflow is whitespace-sensitive and operates on
    // its own delimiters, while image-URL encoding only touches the
    // characters inside ![…](…). Running math first keeps the file in a
    // shape image-URL encoding can reason about per-line.
    const after = fixImageUrls(fixObsidianMath(before));
    if (after !== before) {
      await writeFile(file, after);
      touched++;
      console.log(`[normalize-content] normalised ${file.replace(ROOT + "/", "")}`);
    }
  }
  console.log(
    `[normalize-content] checked ${files.length} file(s); rewrote ${touched}.`
  );
}

main().catch((err) => {
  console.error("[normalize-content] failed:", err);
  process.exit(1);
});
