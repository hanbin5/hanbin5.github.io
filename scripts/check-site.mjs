#!/usr/bin/env node
/**
 * check-site.mjs
 * ---------------------------------------------------------------------
 * Sanity checks on the built site. Run `npm run build` first, then
 * `npm run check`. It only reads dist/ and needs no dependencies.
 *
 *   - every internal link, image, video, poster and srcset resolves, and
 *     every #fragment points at an id on the target page
 *   - each page declares the right <html lang>, has one <h1>, no skipped
 *     heading levels, alt text on every image, a canonical URL, hreflang
 *     alternates (where a translation exists) and a raster social image
 *   - header / footer links stay in the page's language (/en/... on English)
 *   - figures in an article use a caption shape prose.css styles, and a
 *     <picture> source carries width and height
 *   - the home and About pages link every entry and thumbnail to a built
 *     post in the same language
 *   - the archive and the RSS feeds list exactly the posts that were built
 *   - an unlisted (noindex) post is in no archive, feed, sitemap or
 *     previous / next link
 *   - the retired placeholder essay is only a redirect and is in no list
 *   - nothing loads from a third party, and no video autoplays or preloads
 *   - the public copy holds no local paths or leftover notes (FORBIDDEN
 *     below), nor any private name given in CHECK_PRIVATE_TERMS
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = join(fileURLToPath(new URL("..", import.meta.url)), "dist");
const SITE = "https://hanbin5.github.io";
// Fonts are the only third-party requests a page makes at load (display=swap, no cookies).
const THIRD_PARTY_OK = ["https://fonts.googleapis.com/", "https://fonts.gstatic.com/"];
const RETIRED = "/posts/index/";

// Nothing below may appear in published HTML or RSS.
const FORBIDDEN = [
  [/\/Users\/|\/Documents\/|[A-Z]:\\Users\\/, "local file path"],
  [/BEHAVIOR-1K|π0|\bpi0\b|GR00T/i, "removed π0.7 / BEHAVIOR-1K material"],
  [/\b(?:md5|sha-?1|sha-?256)\b[^<\n]{0,30}\b[0-9a-f]{32,64}\b/i, "hash digest (audit trail)"],
  [/Claude|Copilot|AI co-?author|공동 ?작성자|co-authored-by/i, "assistant or co-author mention"],
  [/\bTODO\b|\bFIXME\b|○○○/, "placeholder"],
  [/정리 중인 생각|small space for thoughts/i, "old site description"],
];
// Posts whose subject is an AI tool, so naming it is not leftover boilerplate.
const ASSISTANT_TOPIC = new Set(["/posts/ai-agent-team/"]);
// Private names are kept out of this public repo, so they are passed at run
// time instead: CHECK_PRIVATE_TERMS="name-one|name-two" npm run check
if (process.env.CHECK_PRIVATE_TERMS) {
  FORBIDDEN.push([new RegExp(process.env.CHECK_PRIVATE_TERMS, "i"), "private name (CHECK_PRIVATE_TERMS)"]);
}

if (!existsSync(DIST)) {
  console.error("dist/ not found. Run `npm run build` first.");
  process.exit(2);
}

const problems = [];
const note = (page, message) => problems.push(`${page}: ${message}`);

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
const files = walk(DIST);
const toUrl = (file) => "/" + relative(DIST, file).split(sep).join("/");

const pages = new Map(); // "/en/posts/x/" -> html
const redirects = new Map(); // "/posts/index/" -> "/about/"
for (const file of files.filter((f) => f.endsWith(".html"))) {
  const html = readFileSync(file, "utf8");
  const url = toUrl(file).replace(/index\.html$/, "");
  const refresh = html.match(/http-equiv="refresh" content="\d+;url=([^"]+)"/);
  if (refresh) redirects.set(url, refresh[1]);
  else pages.set(url, html);
}

const tagsOf = (html, name) => html.match(new RegExp(`<${name}\\b[^>]*>`, "gi")) ?? [];
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`));
  return m ? (m[1] ?? m[2]).replace(/&amp;/g, "&") : null;
};
const langOf = (html) => (html.match(/<html[^>]*\slang="([^"]+)"/) ?? [])[1];
const idsOf = (html) => new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const stripCode = (html) => html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "");

// A URL on this site -> the file or page it points at, or null.
function resolve(path) {
  const abs = join(DIST, decodeURIComponent(path));
  if (existsSync(abs) && statSync(abs).isFile()) return abs;
  if (existsSync(join(abs, "index.html"))) return join(abs, "index.html");
  return null;
}
const internal = (url) => {
  if (url.startsWith(SITE)) return url.slice(SITE.length) || "/";
  return url.startsWith("/") && !url.startsWith("//") ? url : null;
};

let linkCount = 0;
function checkLinks(page, html) {
  const urls = [];
  for (const tag of [...tagsOf(html, "a"), ...tagsOf(html, "link")]) urls.push(attr(tag, "href"));
  for (const name of ["img", "source", "video", "script", "iframe"]) {
    for (const tag of tagsOf(html, name)) {
      urls.push(attr(tag, "src"), attr(tag, "poster"));
      const srcset = attr(tag, "srcset");
      if (srcset) srcset.split(",").forEach((part) => urls.push(part.trim().split(/\s+/)[0]));
    }
  }
  for (const tag of tagsOf(html, "meta")) {
    if (/property="og:image"/.test(tag)) urls.push(attr(tag, "content"));
  }
  for (const raw of urls.filter(Boolean)) {
    if (/^(mailto:|tel:|data:|javascript:)/.test(raw)) continue;
    const [beforeHash, hash = ""] = raw.split("#");
    const path = internal(beforeHash === "" ? page : beforeHash);
    if (path === null) continue;
    linkCount++;
    const file = resolve(path.split("?")[0]);
    if (!file) {
      note(page, `broken link ${raw}`);
      continue;
    }
    if (hash && file.endsWith(".html")) {
      const targetHtml = beforeHash === "" ? html : readFileSync(file, "utf8");
      if (!idsOf(targetHtml).has(decodeURIComponent(hash))) note(page, `missing anchor ${raw}`);
    }
  }
}

function checkHead(page, html, lang) {
  if (lang !== (page.startsWith("/en/") ? "en" : "ko")) note(page, `<html lang="${lang}"> does not match the URL`);
  const title = (html.match(/<title>([^<]*)<\/title>/) ?? [])[1];
  if (!title?.trim()) note(page, "empty <title>");
  const desc = tagsOf(html, "meta").find((t) => /name="description"/.test(t));
  if (!desc || (attr(desc, "content") ?? "").length < 20) note(page, "missing or very short meta description");
  const canonical = tagsOf(html, "link").find((t) => /rel="canonical"/.test(t));
  if (!canonical || attr(canonical, "href") !== SITE + page) note(page, `canonical is ${canonical && attr(canonical, "href")}, expected ${SITE + page}`);
  const og = tagsOf(html, "meta").find((t) => /property="og:image"/.test(t));
  if (!og || !/\.(png|jpe?g|webp)$/i.test(attr(og, "content") ?? "")) note(page, "og:image must be a raster image");
}

function checkStructure(page, html) {
  const levels = [...html.matchAll(/<h([1-6])\b/g)].map((m) => +m[1]);
  if (levels.filter((l) => l === 1).length !== 1) note(page, `expected one <h1>, found ${levels.filter((l) => l === 1).length}`);
  levels.forEach((l, i) => {
    if (i > 0 && l > levels[i - 1] + 1) note(page, `heading level jumps from h${levels[i - 1]} to h${l}`);
  });
  for (const tag of tagsOf(html, "img")) {
    if (attr(tag, "alt") === null) note(page, `<img> without alt: ${attr(tag, "src")}`);
  }
}

function checkLanguageLinks(page, html, lang) {
  const parts = [
    ["header", html.match(/<header\b[\s\S]*?<\/header>/)],
    ["footer", html.match(/<footer\b[\s\S]*?<\/footer>/)],
  ];
  for (const [name, m] of parts) {
    if (!m) continue;
    for (const tag of tagsOf(m[0], "a")) {
      if (attr(tag, "data-set-lang")) continue; // the KO / EN switch points at the other language on purpose
      const href = attr(tag, "href");
      if (!href?.startsWith("/")) continue;
      const toEnglish = href.startsWith("/en/");
      if (lang === "en" && !toEnglish) note(page, `${name} link ${href} leaves English`);
      if (lang === "ko" && toEnglish) note(page, `${name} link ${href} leaves Korean`);
    }
  }
}

function checkMedia(page, html) {
  for (const tag of tagsOf(html, "video")) {
    if (/\sautoplay\b/.test(tag)) note(page, "video with autoplay");
    if (attr(tag, "preload") === "auto") note(page, "video with preload=auto");
  }
  const frames = tagsOf(html, "iframe");
  if (frames.length && !page.endsWith("/calendar/")) note(page, "iframe in the initial HTML");
  for (const tag of frames) if (attr(tag, "loading") !== "lazy") note(page, "iframe without loading=lazy");
  for (const tag of [...tagsOf(html, "script"), ...tagsOf(html, "img"), ...tagsOf(html, "source"), ...tagsOf(html, "link")]) {
    const url = attr(tag, "src") ?? (/rel="stylesheet"|rel="preload"/.test(tag) ? attr(tag, "href") : null);
    if (url && /^(https?:)?\/\//.test(url) && !url.startsWith(SITE) && !THIRD_PARTY_OK.some((ok) => url.startsWith(ok))) {
      note(page, `third-party resource ${url}`);
    }
  }
}

// Figures in an article. prose.css styles a caption in two shapes only: a paragraph holding just the
// image followed by a paragraph holding just the caption (or a <picture>), and image + <br> + caption in
// one paragraph. Any other paragraph that mixes an image with text would show an unstyled caption.
function checkFigures(page, html) {
  const article = html.match(/<article\b[^>]*\bclass="prose"[^>]*>[\s\S]*?<\/article>/)?.[0];
  if (!article) return;
  for (const [, inner] of article.matchAll(/<p>((?:(?!<\/p>)[\s\S])*?<img\b(?:(?!<\/p>)[\s\S])*?)<\/p>/g)) {
    const body = inner.trim();
    const alone = /^<img\b[^>]*>$/.test(body);
    const withCaption = /^<img\b[^>]*>\s*<br\s*\/?>\s*<em>[\s\S]*<\/em>$/.test(body);
    const facade = /^<a\b[^>]*\bclass="video-facade"/.test(body);
    if (!alone && !withCaption && !facade) note(page, `paragraph mixes an image with other content: ${body.slice(0, 70)}`);
  }
  // A <picture> swaps images by screen size; the <source> sizes keep the layout from jumping.
  for (const [picture] of article.matchAll(/<picture\b[\s\S]*?<\/picture>/g)) {
    for (const tag of tagsOf(picture, "source")) {
      if (!attr(tag, "width") || !attr(tag, "height")) note(page, `<source> without width and height: ${attr(tag, "srcset")}`);
    }
  }
}

const postUrls = { ko: [], en: [] };
for (const url of pages.keys()) {
  const m = url.match(/^(\/en)?\/posts\/[^/]+\/$/);
  if (m) postUrls[m[1] ? "en" : "ko"].push(url);
}

for (const [page, html] of pages) {
  const lang = langOf(html);
  checkLinks(page, html);
  checkHead(page, html, lang);
  checkStructure(page, html);
  checkLanguageLinks(page, html, lang);
  checkMedia(page, html);
  checkFigures(page, html);
  const copy = stripCode(html);
  for (const [pattern, what] of FORBIDDEN) {
    if (what === "assistant or co-author mention" && ASSISTANT_TOPIC.has(page)) continue;
    const hit = copy.match(pattern);
    if (hit) note(page, `${what}: "${hit[0]}"`);
  }
}

// Translations point at each other.
const slugOf = (url) => url.match(/\/posts\/([^/]+)\/$/)?.[1];
const enSlugs = new Set(postUrls.en.map(slugOf));
const shells = ["/", "/about/", "/archive/", "/calendar/"];
const counterparts = [
  ...shells.map((s) => [s, "/en" + s]),
  ...postUrls.ko.filter((u) => enSlugs.has(slugOf(u))).map((u) => [u, "/en" + u]),
];
for (const [ko, en] of counterparts) {
  if (!pages.has(ko) || !pages.has(en)) {
    note(ko, `no counterpart page ${en}`);
    continue;
  }
  for (const [page, other, otherLang] of [[ko, en, "en"], [en, ko, "ko"]]) {
    const html = pages.get(page);
    const alt = tagsOf(html, "link").find((t) => attr(t, "hreflang") === otherLang);
    if (!alt || attr(alt, "href") !== SITE + other) note(page, `hreflang="${otherLang}" should be ${SITE + other}`);
    if (!tagsOf(html, "link").some((t) => attr(t, "hreflang") === "x-default")) note(page, "missing hreflang x-default");
  }
}

// The home and About pages: every entry and thumbnail leads to a post in the same language.
for (const [page, lang] of [["/", "ko"], ["/about/", "ko"], ["/en/", "en"], ["/en/about/", "en"]]) {
  const html = pages.get(page);
  if (!html) {
    note(page, "page was not built");
    continue;
  }
  const entryLinks = tagsOf(html, "a").filter((t) => /class="[^"]*\bentry-more\b/.test(t)).map((t) => attr(t, "href"));
  const tileLinks = tagsOf(html, "a").filter((t) => /class="[^"]*\btile\b/.test(t)).map((t) => attr(t, "href"));
  if (entryLinks.length < 5) note(page, `only ${entryLinks.length} entry links`);
  if (tileLinks.length < 3) note(page, `only ${tileLinks.length} showcase thumbnails`);
  for (const href of [...entryLinks, ...tileLinks]) {
    const prefix = lang === "en" ? "/en/posts/" : "/posts/";
    if (!href.startsWith(prefix)) note(page, `entry link ${href} is not a ${lang} post`);
    else if (!pages.has(href)) note(page, `entry link ${href} has no built page`);
  }
}

// Unlisted posts are built with a noindex tag and appear in no list.
const isNoindex = (html) =>
  tagsOf(html, "meta").some((t) => attr(t, "name") === "robots" && /noindex/.test(attr(t, "content") ?? ""));
const unlisted = new Set([...postUrls.ko, ...postUrls.en].filter((u) => isNoindex(pages.get(u))));
for (const [page, html] of pages) {
  const nav = html.match(/<nav class="post-nav"[\s\S]*?<\/nav>/)?.[0] ?? "";
  for (const tag of tagsOf(nav, "a")) {
    if (unlisted.has(attr(tag, "href"))) note(page, `previous / next link to unlisted ${attr(tag, "href")}`);
  }
}

// Archive and RSS list what was built, minus unlisted posts (English also lists Korean-only posts).
const listed = {
  ko: postUrls.ko.filter((u) => !unlisted.has(u)),
  en: postUrls.en.filter((u) => !unlisted.has(u)),
};
const listedEnSlugs = new Set(listed.en.map(slugOf));
const expectedPosts = {
  ko: listed.ko,
  en: [...listed.en, ...listed.ko.filter((u) => !listedEnSlugs.has(slugOf(u)))],
};
for (const [lang, archive, feed] of [["ko", "/archive/", "/rss.xml"], ["en", "/en/archive/", "/en/rss.xml"]]) {
  const rows = tagsOf(pages.get(archive) ?? "", "a")
    .filter((t) => /class="[^"]*\barchive-row\b/.test(t))
    .map((t) => attr(t, "href"));
  const xml = existsSync(join(DIST, feed)) ? readFileSync(join(DIST, feed), "utf8") : "";
  const items = [...xml.matchAll(/<item>[\s\S]*?<link>([^<]+)<\/link>/g)].map((m) => new URL(m[1]).pathname);
  for (const [what, list] of [["archive", rows], ["feed", items]]) {
    const where = what === "archive" ? archive : feed;
    for (const u of expectedPosts[lang]) if (!list.includes(u)) note(where, `missing ${u}`);
    for (const u of list) if (!expectedPosts[lang].includes(u)) note(where, `unexpected ${u}`);
    if (new Set(list).size !== list.length) note(where, "duplicate entries");
  }
  if (!xml.includes(`<language>${lang}`)) note(feed, `feed language is not ${lang}`);
  for (const [pattern, what] of FORBIDDEN) if (pattern.test(xml)) note(feed, what);
}

// The retired placeholder essay.
if (pages.has(RETIRED)) note(RETIRED, "still built as a page");
if (redirects.get(RETIRED) !== "/about/") note(RETIRED, `should redirect to /about/, goes to ${redirects.get(RETIRED)}`);
for (const f of files.filter((f) => /sitemap.*\.xml$/.test(f))) {
  const xml = readFileSync(f, "utf8");
  if (xml.includes(RETIRED) || xml.includes("/posts/index")) note(toUrl(f), "lists the retired essay");
  for (const u of unlisted) if (xml.includes(SITE + u)) note(toUrl(f), `lists unlisted ${u}`);
  for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const path = internal(m[1]);
    if (path && !resolve(path)) note(toUrl(f), `lists ${m[1]}, which was not built`);
  }
}

console.log(`${pages.size} pages, ${redirects.size} redirect(s), ${linkCount} internal links checked.`);
if (problems.length) {
  console.log(`\n${problems.length} problem(s):\n` + problems.map((p) => " - " + p).join("\n"));
  process.exit(1);
}
console.log("site check passed");
