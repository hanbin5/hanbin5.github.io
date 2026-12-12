/**
 * rehype-shift-headings
 * ---------------------------------------------------------------------
 * The post layout already prints the title as the page's <h1>, so the
 * headings inside a post body should start at <h2>. Notes written in
 * Obsidian often open with `# Title`, which would give the page several
 * <h1> elements and break the outline for screen readers and the
 * table of contents.
 *
 * When the shallowest heading in a post is above <h2>, every heading is
 * moved down by the same amount (so `#`, `##`, `###` become h2, h3, h4
 * and the hierarchy is preserved; the deepest level is capped at h6).
 * A body that already starts at <h2> is left untouched.
 */
const HEADING = /^h([1-6])$/;

export default function rehypeShiftHeadings() {
  return (tree) => {
    const headings = [];
    const walk = (node) => {
      if (node.type === "element" && HEADING.test(node.tagName)) headings.push(node);
      node.children?.forEach(walk);
    };
    walk(tree);
    if (headings.length === 0) return;

    const shift = 2 - Math.min(...headings.map((h) => Number(h.tagName[1])));
    if (shift <= 0) return;
    for (const h of headings) h.tagName = `h${Math.min(6, Number(h.tagName[1]) + shift)}`;
  };
}
