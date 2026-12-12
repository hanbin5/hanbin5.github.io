/**
 * Site-wide i18n helpers: which languages exist, how URLs are localized and
 * the small UI strings that are not part of a page's own content.
 *
 * Routing scheme (see README, "Languages"):
 *   Korean  → the original URLs   /  /about/  /archive/  /posts/<slug>/
 *   English → the same paths under /en/  /en/about/  /en/archive/  /en/posts/<slug>/
 */

export const LANGS = ["ko", "en"] as const;
export type Lang = (typeof LANGS)[number];

export const DEFAULT_LANG: Lang = "ko";

/** localStorage key that holds a manual choice made with the KO/EN toggle. */
export const LANG_STORAGE_KEY = "hanbin-lang";

export const OG_LOCALE: Record<Lang, string> = { ko: "ko_KR", en: "en_US" };

export type Alternates = Partial<Record<Lang, string>>;

/**
 * Localize a site path. Directory-style paths get a trailing slash (the
 * build emits `<path>/index.html`), file-style paths such as `/rss.xml` do not.
 */
export function localePath(lang: Lang, path: string): string {
  let clean = "/" + path.replace(/^\/+/, "");
  const last = clean.split("/").pop() ?? "";
  if (!last.includes(".") && !clean.endsWith("/")) clean += "/";
  if (lang === DEFAULT_LANG) return clean;
  return clean === "/" ? "/en/" : `/en${clean}`;
}

/** `/en/about/` → `/about/`; paths without a language prefix are returned unchanged. */
export function stripLocale(pathname: string): string {
  const stripped = pathname.replace(/^\/en(?=\/|$)/, "");
  return stripped === "" ? "/" : stripped;
}

export function langFromPath(pathname: string): Lang {
  return /^\/en(\/|$)/.test(pathname) ? "en" : "ko";
}

/** Alternates for a page that exists, at the same path, in every language. */
export function pageAlternates(pathname: string): Alternates {
  const rest = stripLocale(pathname);
  return { ko: localePath("ko", rest), en: localePath("en", rest) };
}

export const ui = {
  ko: {
    skipLink: "본문으로 건너뛰기",
    languageLabel: "언어",
    navLabel: "주요 메뉴",
    footerLabel: "사이트 링크",
    footerTagline: "오한빈의 연구·프로젝트 포트폴리오. 중앙대학교 소프트웨어학부.",
    siteDescription:
      "중앙대학교 소프트웨어학부 학부생 오한빈의 연구·프로젝트 포트폴리오. World model과 Physical AI를 다룹니다.",
    archiveDescription: "실험 기록과 프로젝트 글 전체 — Hanbin Oh.",
    archiveIntro: "수업·연구·프로젝트의 실험 기록과 노트입니다.",
    archiveEmpty: "해당 조건에 맞는 글이 아직 없습니다.",
    originalLanguageNote: "한국어 원문",
    backToArchive: "← 전체 글",
    newerPost: "다음 글",
    olderPost: "이전 글",
    postNavLabel: "이전·다음 글",
    contentsLabel: "목차",
  },
  en: {
    skipLink: "Skip to content",
    languageLabel: "Language",
    navLabel: "Main menu",
    footerLabel: "Site links",
    footerTagline: "Research and project portfolio of Hanbin Oh, School of Computer Science and Engineering, Chung-Ang University.",
    siteDescription:
      "Research and project portfolio of Hanbin Oh, an undergraduate at Chung-Ang University working on world models and physical AI.",
    archiveDescription: "The full archive of experiment logs and project write-ups — Hanbin Oh.",
    archiveIntro: "Experiment logs and notes from courses, research and projects.",
    archiveEmpty: "No entries match these filters yet.",
    originalLanguageNote: "Korean original",
    backToArchive: "← All posts",
    newerPost: "Newer",
    olderPost: "Older",
    postNavLabel: "Previous and next posts",
    contentsLabel: "Contents",
  },
} as const satisfies Record<Lang, Record<string, string>>;
