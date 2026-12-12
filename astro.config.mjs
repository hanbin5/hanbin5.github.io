import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

import remarkObsidianCallouts from "./src/plugins/remark-obsidian-callouts.mjs";
import remarkObsidianBreaks from "./src/plugins/remark-obsidian-breaks.mjs";
import rehypeShiftHeadings from "./src/plugins/rehype-shift-headings.mjs";

// https://astro.build/config
export default defineConfig({
  site: "https://hanbin5.github.io",
  // The unfinished one-line essay is retired (see RETIRED_POST_IDS in
  // src/lib/posts.ts); its old URL goes to the About page.
  redirects: {
    "/posts/index": "/about/",
  },
  integrations: [
    sitemap({
      // Adds <xhtml:link rel="alternate" hreflang> pairs for pages that exist
      // in both languages (/ ↔ /en/, /posts/x/ ↔ /en/posts/x/).
      i18n: { defaultLocale: "ko", locales: { ko: "ko-KR", en: "en-US" } },
      // Redirect stubs are not pages worth indexing.
      filter: (page) => !page.includes("/posts/index"),
    }),
  ],
  markdown: {
    // Plugin order matters:
    //   1. remarkObsidianCallouts — runs on the parsed AST and converts
    //      `> [!type] title` blockquotes into <div class="callout ...">
    //      structures BEFORE remark-math so callout-internal `$$` is
    //      still parsed as math (the rewritten div keeps math children).
    //   2. remarkMath — finds `$$...$$` block math and `$...$` inline.
    //      Mid-paragraph `$$` in source markdown is reflowed by the
    //      `prebuild` content-normaliser script (scripts/normalize-content.mjs)
    //      so by the time we get here every `$$` block sits on its own
    //      line with blank lines around it.
    //   3. remarkObsidianBreaks — converts single \n inside paragraphs
    //      to <br> so prose authored in Obsidian (which has "strict
    //      line breaks" off by default) renders the same way here.
    //   4. rehypeShiftHeadings — keeps the post title as the only <h1>
    //      (a note that opens with `# Title` has its headings moved down).
    remarkPlugins: [remarkObsidianCallouts, remarkMath, remarkObsidianBreaks],
    rehypePlugins: [
      rehypeShiftHeadings,
      [
        rehypeKatex,
        {
          // MathJax compatibility knobs
          strict: false,        // allow non-standard LaTeX without warnings
          throwOnError: false,  // never crash the build on a bad equation
          output: "htmlAndMathml",
          trust: true,
          macros: {
            // Helpers commonly used in MathJax-authored docs
            "\\RR": "\\mathbb{R}",
            "\\NN": "\\mathbb{N}",
            "\\ZZ": "\\mathbb{Z}",
          },
        },
      ],
    ],
    shikiConfig: {
      theme: "github-light",
      wrap: true,
    },
  },
  build: {
    assets: "assets",
  },
});
