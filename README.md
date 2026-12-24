# hanbin5.github.io — Hanbin Oh

Research portfolio and notes in Korean and English, built with **Astro** and
deployed to GitHub Pages. Posts come from an Obsidian vault (tag-based
publishing) or are written directly in this repository.

---

## What lives where

```
hanbin5.github.io/
├── content/
│   ├── posts/          ← synced from Obsidian (publish: true)
│   └── repo-only/      ← authored here, never touched by sync
│       └── en/         ← English translations of the repo-only posts
├── public/
│   ├── attachments/    ← selectively synced from Obsidian
│   ├── figures/        ← repository-owned figures, one folder per project, and the
│   │                      home-page portrait (`figures/profile/`); never touched by sync
│   ├── og/             ← social share card (1200×630 PNG; many scrapers skip SVG)
│   └── favicon.svg
├── obsidian-templates/
│   ├── post.md         ← frontmatter template for new posts
│   └── README.md       ← authoring guide (publish model, tags, KaTeX)
├── src/
│   ├── content.config.ts       Zod schema + posts/repo-only loader
│   ├── i18n/
│   │   ├── index.ts            languages, localePath(), small UI strings
│   │   └── about.ts            CV / home copy in Korean and English
│   ├── layouts/                JournalLayout, PostLayout, BaseHead
│   ├── components/             AboutSection (home / CV), EntryMedia, ArchiveList,
│   │                           TopBar, Footer, TableOfContents, Calendar*
│   ├── pages/                  / about archive calendar posts/[...slug] rss.xml
│   │   └── en/                 the same pages under /en/
│   ├── lib/                    posts.ts (language-aware queries, retired posts), feed.ts
│   ├── plugins/                remark / rehype plugins (Obsidian callouts, math, headings)
│   └── styles/
│       ├── tokens.css          CAU blue + semantic tokens
│       ├── base.css            reset, focus ring, anchor offset
│       └── prose.css           article reading view
├── scripts/
│   ├── sync-from-vault.sh      Vault → content/posts (tag-based)
│   ├── normalize-content.mjs   pre-build math / image-URL pass
│   └── check-site.mjs          `npm run check`: audit of the built `dist/`
├── .github/workflows/deploy.yml
└── astro.config.mjs
```

---

## Home page layout

`/` and `/en/` (and `/about/`, `/en/about/`) render `AboutSection.astro`; all
text comes from `src/i18n/about.ts`. Top to bottom:

1. **Intro**: a small portrait, the name, a one-sentence bio, a few facts
   (affiliation, interests, links) and a mosaic of thumbnails from `showcase`
   (hidden on small screens).
2. **Publications**: the PhD-WM preprint card (title, authors with the
   highlighted author, "Preprint 2026" badge, TL;DR, teaser figure, links).
3. **Research experience**, then **Projects**: one media-led row per entry.
   Projects are ordered most recent first.
4. **Education**, **Skills**.
5. **Contact**: a closing panel with the ways to reach me; the full calendar
   stays on `/calendar/`.

A numbered section index follows the page on screens wider than 1000px.

### Editing the CV

All of it is in `src/i18n/about.ts` (one `ko` and one `en` object; keep the two
in step).

| Field | What it does |
|---|---|
| `lede`, `meta` | the one-sentence bio and the small facts list under it |
| `publication` | the exported `publication` object holds the Preprint's title, authors, links and teaser figure; the `publication` inside each language holds its TL;DR, caption and hover details |
| `research`, `projects`, … | entries: `title`, `meta`, `summary`, `details` (hover / focus bullets), `media`, and `slug` for the "read more" link to the full post |
| `showcase` | slugs of the entries whose thumbnails form the intro mosaic |
| `contact` | the closing panel; a leading `/` in an `href` is localized |
| `readMore`, `detailsLabel`, `sectionsLabel`, `showcaseLabel`, `playVideo` | visible hint and accessible names for the controls above |

The archive (`/archive/`, `/en/archive/`) lists every post and filters by
category and project (a post's tags). Both filters deep-link:
`/archive/?tag=inner-king&category=Log`.

---

## Languages (KO / EN)

The site exists in Korean and English. It is static (GitHub Pages), so each
language is a separate set of pages and the browser picks between them.

| | Korean (default) | English |
|---|---|---|
| Home / CV | `/` | `/en/` |
| About | `/about/` | `/en/about/` |
| Archive | `/archive/` | `/en/archive/` |
| Calendar | `/calendar/` | `/en/calendar/` |
| Post | `/posts/<slug>/` | `/en/posts/<slug>/` |
| RSS | `/rss.xml` | `/en/rss.xml` |

Every existing URL keeps working and stays Korean. Pages that exist in both
languages declare each other with `<link rel="alternate" hreflang>` (plus
`x-default` → Korean) and the sitemap lists the pairs.

**Choosing the language.** A script in `<head>` (`src/layouts/BaseHead.astro`)
runs before the page is painted:

1. A choice made with the **KO / EN toggle** in the top bar is stored in
   `localStorage` (`hanbin-lang`) and always wins.
2. Otherwise the first entry of `navigator.languages` that is Korean (`ko…`)
   or English (`en…`) decides: Korean if it is Korean, English in every other
   case (including when no preference matches).
3. If that language differs from the page's and a translation of the page
   exists, the script calls `location.replace()` to it, keeping query string
   and hash. The page is hidden until the navigation happens, so the wrong
   language never flashes. Pages without a translation (see below) are left
   alone, and crawlers are not redirected.

So an English link such as `/en/` opens in Korean for a Korean browser until
the visitor toggles to EN once.

**Where the text lives**

- CV / home page copy, headings and the Publications entry:
  `src/i18n/about.ts` (one `ko` and one `en` object; keep entries in step).
- Small UI strings (skip link, empty archive message, …): `ui` in
  `src/i18n/index.ts`. Top-bar and footer labels are English in both languages
  by design.
- Posts: the Korean file is `content/repo-only/<slug>.md`; its English
  translation is `content/repo-only/en/<slug>.md` (id `en/<slug>`, served at
  `/en/posts/<slug>/`). Tags and `category` stay identical so archive filters
  match; an English post carries the same № as its Korean original.
- Posts synced from the vault (`content/posts/`, e.g. `isaac-sim`,
  `markov-decision-process`) stay in the language they were written in and
  have no English page. The English archive still lists them, marked "Korean
  original", and links to the Korean page; their KO / EN toggle goes to the
  other language's archive.

`npm run sync` only rewrites `content/posts/` and `public/attachments/`, so
translations in `content/repo-only/en/` are never touched. To add a language
version of a new repo-only post, add the file under `en/` and (for a CV entry)
the matching `slug` in `src/i18n/about.ts`. There is no Astro `i18n` config:
the routing is plain folders plus the helpers in `src/i18n/index.ts`.

### Hover details and media on CV entries

On the home page, the Publications entry and every entry in Research / Projects
show their real media as a thumbnail right away, and open their `details` list
(2–3 short bullets) on hover or keyboard focus; the title, summary and links
never depend on hovering. The Publications entry opens the teaser figure plus
`publication.details`. For Research / Projects the "read more" link stays
visible. All of it lives in `src/i18n/about.ts` (per language). `media.kind` is
one of:

- `images`: one or more stills (WebP in `public/figures/<slug>/`).
- `video`: a muted looping MP4 with a `poster`. It is `preload="none"`, is
  requested only on the first hover/focus, and pauses and rewinds on leave.
- `youtube`: shows a local poster image. The privacy-enhanced YouTube iframe
  (`youtube-nocookie.com`, muted) is created only when the entry is hovered or
  focused, and a click on the poster opens an interactive player with sound and
  controls; nothing from YouTube loads with the page.

Only real visuals from the project's sources are used; an entry without one
simply has no `media` and shows the details alone. With `prefers-reduced-motion`
nothing autoplays (posters only), on devices without hover the clips show native
controls and the entries show their details expanded, and changing either
setting while the page is open stops anything that is playing.

Keep clips short and small (the hover loops are 720p-or-less H.264, a few
hundred KB). Adding a *new* `content/` folder or changing
`src/content.config.ts` needs a dev-server restart; if an edit to an existing
post does not show up, restart `npm run dev` as well.

---

## Writing a new post

**Two paths, same contract.**

### Path A — From Obsidian (recommended)

1. Insert the template at `obsidian-templates/post.md` (or copy it to
   your Obsidian templates folder).
2. Fill the frontmatter; **set `publish: true`** when ready to publish.
3. In the repo:

```bash
npm run sync        # Vault → content/posts, filtered by `publish: true`
npm run dev         # preview at http://localhost:4321
# or
npm run sync:dev    # sync + dev in one step
```

Read `obsidian-templates/README.md` for the full authoring guide —
frontmatter fields, tag/project convention, image handling, KaTeX gotchas.

### Path B — Directly in this repo

Create `content/repo-only/slug.md`:

```md
---
title: "제목"
date: 2026-05-01
dek: "부제"
category: "Essay"        # one of: Essay | Note | Log | Review (default: Essay)
                         # `type:` is also accepted as an alias.
readtime: "6분 분량"
tags: [project-name]
publish: true            # `draft: true`만 발행을 막음. draft 줄이 없거나 비어 있으면 발행됨.
---

본문. **마크다운**과 $LaTeX$ 수식 전부 지원.
```

Repo-only posts are read by the same collection and published at
`/posts/<slug>/`; they are not generated from the vault. The `npm run sync`
command deletes and recreates `content/posts/` and `public/attachments/`,
but leaves `content/repo-only/` and `public/figures/` untouched. Put articles
authored in this repository and their figures in those preserved locations.
To add an English version, create `content/repo-only/en/<slug>.md` with the
same frontmatter (translated `title`/`dek`, `readtime: "6 min read"`); see
[Languages](#languages-ko--en).

### Unlisted posts (link only)

Add `unlisted: true` to the frontmatter to share a post by link only. The page
is built at its normal URL with `<meta name="robots" content="noindex">`, but
it is left out of the archive, both RSS feeds, the sitemap and the previous /
next links of other posts. A translation under `en/` needs its own
`unlisted: true`. This is not access control: anyone with the link can read the
page, and its source is visible in this public repository. Remove the line to
list the post normally.

### Figures and captions

Write a caption as an italic line right under the image; a blank line between
the two works as well. Both render as a muted caption. A diagram that becomes
unreadable when scaled down to a phone can ship a second, narrow layout with
`<picture>`; the `<source>` size keeps the page from jumping while it loads
(`inner-king.md` does this for its pipeline figure):

```html
<picture>
<source media="(max-width: 799px)" srcset="/figures/<slug>/diagram-mobile.svg" width="360" height="584">
<img src="/figures/<slug>/diagram.svg" alt="Describe the figure" width="960" height="300" decoding="async">
</picture>

*Figure 1. The caption.*
```

### Video in an article

Do not paste a YouTube `<iframe>` into a post: it would pull in Google scripts
with the page. Use a poster link instead. `PostLayout` turns it into the player
(`youtube-nocookie.com`, with sound and controls) when it is clicked, and
nothing is requested from YouTube before that:

```html
<a class="video-facade" href="https://www.youtube.com/watch?v=VIDEO_ID" data-youtube="VIDEO_ID" data-title="Demo video"><img src="/figures/<slug>/demo-thumb.webp" alt="Describe the frame" width="960" height="540" loading="lazy" decoding="async"><span class="video-facade-play" aria-hidden="true"></span><span class="video-facade-label">Watch on YouTube</span></a>
```

### Retiring a synced note

`npm run sync` recreates `content/posts/`, so a vault note that should not be
public cannot simply be deleted there. Add its id to `RETIRED_POST_IDS` in
`src/lib/posts.ts`: the note then disappears from every page, listing, the RSS
feeds and the sitemap. If its old URL should keep working, add a redirect under
`redirects` in `astro.config.mjs` (the unfinished one-line essay,
`/posts/index`, goes to `/about/`).

### Publish model

Publishing is gated at the note level, not by folder:

| frontmatter                              | result                                |
|------------------------------------------|---------------------------------------|
| `publish: false` (or missing)            | stays in vault only                   |
| `publish: true` + no `draft:` line       | synced to site on next `npm run sync` |
| `publish: true` + `draft: false`         | synced to site on next `npm run sync` |
| `publish: true` + `draft:` (empty value) | synced to site on next `npm run sync` |
| `publish: true` + `draft: true`          | sync skips it (draft override)        |

Single safety bit: `publish: true`. Setting `draft: true` is the only
thing that pulls a publish-flagged note back. Vault organization (daily
notes, research, drafts) is independent of what's public.

### Project model (tags)

A post's tags are its projects: the first tag is the primary project, and every
tag is a project filter in the archive (most-used first). Example:

```yaml
tags: [slam-research]                  # filter: slam-research
tags: [slam-research, kalman-study]    # filters: slam-research and kalman-study
tags: []                               # no project filter; still listed under "All"
```

`/archive/?tag=slam-research` opens the archive with that project preselected.

### Category model (genre)

Category is a closed enum — adding a new value is a deliberate edit to
`src/content/config.ts` (`CATEGORIES`), not a free-form string. This
prevents typo drift and lets the archive filter list exactly what exists.

| Category | Use it for                                                   |
|----------|--------------------------------------------------------------|
| `Essay`  | Long-form thinking, argument-shaped writing (default)        |
| `Note`   | Learning notes — what you wrote to teach yourself            |
| `Log`    | Work / experiment / reading logs — time-stamped artifacts    |
| `Review` | Reviews of papers, books, tools — reactive writing           |

`/archive` exposes Category alongside Project as a second filter axis
(AND-combined). Deep link both at once:
`/archive?tag=slam-research&category=Note`.

---

## Local development

```bash
npm install
npm run dev         # http://localhost:4321
npm run build       # produces dist/
npm run check       # audits dist/ (run after a build)
npm run preview     # serve dist/ locally
```

`npm run check` (`scripts/check-site.mjs`, no dependencies) reads the built
`dist/` and exits non-zero on a problem. It covers: internal links, images and
`#anchors`; `<html lang>`, one `<h1>` per page and no skipped heading levels;
image alt text; canonical / `hreflang` / raster `og:image`; figures in an article
using a caption shape `prose.css` styles (and `<picture>` sources that carry
`width` and `height`); the localized header
and footer links on every language; that each CV "read more" and thumbnail link
lands on a built post in the same language; archive and RSS parity between KO
and EN; the retired-post redirect; no third-party host other than Google Fonts,
no autoplay and no stray iframe; and public-copy patterns that must not ship
(local paths, assistant or co-author boilerplate, placeholders, and any private
names passed at run time, e.g. `CHECK_PRIVATE_TERMS="name-one|name-two" npm run check`;
keep private names out of the repo itself). The deploy workflow does not run it,
so run it before pushing.

## Deployment

`git push` to `main` triggers `.github/workflows/deploy.yml`:

1. `npm ci`
2. `npm run build`
3. Upload `dist/` as the Pages artifact and deploy.

## Math

Rendered with **KaTeX** via `remark-math` + `rehype-katex`. MathJax
syntax is largely compatible:

- `$inline$`, `$$block$$`, `\begin{align}` — identical.
- `\label` / `\ref` — limited; use `\tag{}` for numbered equations.
- `\require{AMS}` — unnecessary; AMS is built-in.
- Shared macros (e.g. `\RR`, `\NN`, `\ZZ`) live in `astro.config.mjs`
  under `rehypeKatex > macros`.

## Colors

The theme colour is deliberately **CAU blue** (`--cau-blue: #2155A4`, Pantone
2945 C). `src/styles/tokens.css` maps it, with cool neutrals, to the semantic
roles that components use instead of raw colours; change `--cau-blue` to
rebrand.

| Role | Token | Value |
|------|-------|-------|
| Links, badges, markers, focus accents | `--accent` (= `--cau-blue`) | `#2155A4` |
| Hover / dark accent | `--accent-hover` | `#163f80` |
| Tinted surface | `--accent-soft` | `#e1e9f5` |
| Accent on a dark surface | `--accent-tint` | `#9dbcec` |
| Page / raised surface | `--paper` / `--paper-2` | `#f5f7fa` / `#ffffff` |
| Text | `--ink` / `--ink-2` / `--muted` | `#10141c` / `#39424f` / `#586273` |
| Error callouts | `--danger` | `#b3202c` |

Every text and background pair used for small text is at least 4.5:1
(WCAG 2.x AA); keep it that way when changing a token.

