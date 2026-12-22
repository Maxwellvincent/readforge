import type { ArticleSection } from "@/types";

/** Plain text of a section, for quizzes and speed reading. */
export function sectionText(s: ArticleSection): string {
  return s.blocks
    .filter((b) => b.kind !== "table" && b.kind !== "heading")
    .map((b) => b.text)
    .join("\n\n");
}
