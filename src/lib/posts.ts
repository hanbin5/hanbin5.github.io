import { getCollection, type CollectionEntry } from "astro:content";
import type { Alternates, Lang } from "../i18n";

/**
 * Shared helpers for querying posts. Centralized so that:
 *   - "exclude drafts" logic lives in one place
 *   - sort order is consistent everywhere
 *   - each cell of the magazine can derive its display strings the same way
 *
 * Languages: a post's language is encoded in its id. English translations
 * are authored in content/repo-only/en/<slug>.md and get the id `en/<slug>`
 * (served at /en/posts/<slug>/); every other post is Korean (or, for notes
 * synced from the vault, whatever language they were written in) and is
 * served at /posts/<id>/.
 */

export type Post = CollectionEntry<"post">;

/**
 * Posts kept out of every page, listing and feed even though they exist in the
 * content folder. `content/posts/` is rewritten by the vault sync, so a note
 * that should not be public is filtered here instead of being deleted there.
 * `index` is the unfinished one-line "Hanbin Oh" essay; its old URL redirects
 * to the About page (see `redirects` in astro.config.mjs).
 */
const RETIRED_POST_IDS = new Set(["index"]);

export function postLang(p: Post): Lang {
  return p.id.startsWith("en/") ? "en" : "ko";
}

/** The language-neutral slug: `en/phd-wm` and `phd-wm` are the same post. */
export function postSlug(p: Post): string {
  return p.id.replace(/^en\//, "");
}

async function getAllPublished(): Promise<Post[]> {
  const all = await getCollection("post");
  return all
    .filter((p) => !p.data.draft && !RETIRED_POST_IDS.has(p.id))
    .sort(
      (a, b) => b.data.date.valueOf() - a.data.date.valueOf(),
    );
}

/** Posts that have a page of their own in `lang` (one route per post), unlisted ones included. */
export async function getPostsWrittenIn(lang: Lang): Promise<Post[]> {
  return (await getAllPublished()).filter((p) => postLang(p) === lang);
}

/**
 * Posts a reader of `lang` should see in listings (archive, RSS).
 * Korean readers see every Korean post. English readers see the English
 * translations plus any post that has no English version yet (they link
 * to the original page), so nothing disappears from the English archive.
 * Posts with `unlisted: true` have a page but are never part of a listing.
 */
export async function getPublishedPosts(lang: Lang = "ko"): Promise<Post[]> {
  const all = (await getAllPublished()).filter((p) => !p.data.unlisted);
  if (lang === "ko") return all.filter((p) => postLang(p) === "ko");
  const translated = new Set(all.filter((p) => postLang(p) === "en").map(postSlug));
  return all.filter((p) => postLang(p) === "en" || !translated.has(postSlug(p)));
}

/** Where each translation of a post lives, for hreflang and the KO/EN switch. */
export function postAlternates(post: Post, all: Post[]): Alternates {
  const slug = postSlug(post);
  const alternates: Alternates = {};
  for (const p of all) {
    if (postSlug(p) === slug) alternates[postLang(p)] = postHref(p) + "/";
  }
  return alternates;
}

/** The next newer / older post in `list` (newest first), for the links under an article. */
export function postNeighbors(
  post: Post,
  list: Post[],
): { newer?: { title: string; href: string }; older?: { title: string; href: string } } {
  const i = list.findIndex((p) => p.id === post.id);
  if (i < 0) return {};
  const link = (p?: Post) =>
    p ? { title: p.data.title.replace(/<[^>]+>/g, ""), href: postHref(p) + "/" } : undefined;
  return { newer: link(list[i - 1]), older: link(list[i + 1]) };
}

export function shortDate(d: Date): string {
  // "04.18"
  return `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

export function longDate(d: Date): string {
  // "2026.04.18"
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

export function postHref(p: Post): string {
  // The glob loader strips the `.md` from `id`, so this is just a
  // bare-slug → URL transform. English translations live under /en/.
  return postLang(p) === "en" ? `/en/posts/${postSlug(p)}` : `/posts/${p.id}`;
}

/**
 * Tiny English pluralizer. Centralized so headers / counts / chips
 * never disagree (the archive client JS already had this rule inline —
 * everywhere else used to hardcode the plural form).
 */
export function plural(n: number, singular: string, pluralForm?: string): string {
  return `${n} ${n === 1 ? singular : (pluralForm ?? singular + "s")}`;
}

/**
 * Build the chronological rank index. Posts are numbered from the
 * oldest forward, so a post's № stays put when newer posts get added —
 * the page-level slice/filter can change without renumbering anything.
 *
 * Pass the Korean post list: ranks are keyed by slug, so an English
 * translation carries the same № as its original.
 */
export function buildRankById(posts: Post[]): Map<string, number> {
  const oldestFirst = [...posts].reverse();
  const rankById = new Map<string, number>();
  oldestFirst.forEach((p, i) => rankById.set(postSlug(p), i + 1));
  return rankById;
}

/**
 * Derive a display "number" for a post — "№ 001" style, prefix
 * included. If the frontmatter supplies a literal `number` (e.g.
 * "№ 012"), it wins.
 */
export function postNumber(p: Post, rankFromOldest: number): string {
  if (p.data.number) return p.data.number;
  return `№ ${String(rankFromOldest).padStart(3, "0")}`;
}
