"use client";
// Parse an EPUB in the browser: unzip, read the spine in reading order, and
// turn each XHTML file into paragraphs. Nothing but the text leaves the device.
import { unzipSync, strFromU8 } from "fflate";
import { normalizeChapters, type ChapterInput } from "./chapters";

export interface ParsedBook {
  title: string;
  author: string;
  chapters: ChapterInput[];
}

function parseXml(s: string, type: DOMParserSupportedType = "application/xml") {
  return new DOMParser().parseFromString(s, type);
}

function resolve(base: string, href: string) {
  const parts = (base.includes("/") ? base.slice(0, base.lastIndexOf("/") + 1) : "").split("/").filter(Boolean);
  for (const seg of decodeURIComponent(href.split("#")[0]).split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

export async function parseEpub(file: File): Promise<ParsedBook> {
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const read = (p: string) => {
    const f = files[p] ?? files[Object.keys(files).find((k) => k.toLowerCase() === p.toLowerCase()) ?? ""];
    return f ? strFromU8(f) : null;
  };

  const container = read("META-INF/container.xml");
  if (!container) throw new Error("Not a valid EPUB (no container.xml).");
  const opfPath = parseXml(container).querySelector("rootfile")?.getAttribute("full-path");
  if (!opfPath) throw new Error("Not a valid EPUB (no package file).");
  const opf = parseXml(read(opfPath) ?? "");

  const meta = (tag: string) => opf.getElementsByTagNameNS("*", tag)[0]?.textContent?.trim() ?? "";
  const manifest = new Map<string, { href: string; type: string; props: string }>();
  opf.querySelectorAll("manifest > item").forEach((it) =>
    manifest.set(it.getAttribute("id") ?? "", {
      href: it.getAttribute("href") ?? "",
      type: it.getAttribute("media-type") ?? "",
      props: it.getAttribute("properties") ?? "",
    })
  );

  // Chapter titles from the table of contents (EPUB 3 nav or EPUB 2 NCX).
  const titles = new Map<string, string>();
  const nav = [...manifest.values()].find((m) => m.props.includes("nav"));
  if (nav) {
    const doc = parseXml(read(resolve(opfPath, nav.href)) ?? "", "application/xhtml+xml");
    doc.querySelectorAll("nav a[href]").forEach((a) => {
      const p = resolve(resolve(opfPath, nav.href), a.getAttribute("href") ?? "");
      if (!titles.has(p)) titles.set(p, a.textContent?.trim() ?? "");
    });
  } else {
    const ncx = [...manifest.values()].find((m) => m.type === "application/x-dtbncx+xml");
    if (ncx) {
      const doc = parseXml(read(resolve(opfPath, ncx.href)) ?? "");
      doc.querySelectorAll("navPoint").forEach((np) => {
        const src = np.querySelector("content")?.getAttribute("src");
        const label = np.querySelector("navLabel text")?.textContent?.trim();
        if (src && label) {
          const p = resolve(resolve(opfPath, ncx.href), src);
          if (!titles.has(p)) titles.set(p, label);
        }
      });
    }
  }

  const raw: ChapterInput[] = [];
  opf.querySelectorAll("spine > itemref").forEach((ref) => {
    const item = manifest.get(ref.getAttribute("idref") ?? "");
    if (!item || !/html/.test(item.type)) return;
    const path = resolve(opfPath, item.href);
    const html = read(path);
    if (!html) return;
    const doc = parseXml(html, "text/html");
    doc.querySelectorAll("script, style, nav").forEach((n) => n.remove());
    const blocks = [...doc.body.querySelectorAll("p, h1, h2, h3, h4, li, blockquote")]
      .filter((el) => !el.querySelector("p, li"))
      .map((el) => el.textContent?.replace(/\s+/g, " ").trim() ?? "")
      .filter(Boolean);
    const text = blocks.length ? blocks.join("\n\n") : (doc.body.textContent ?? "").replace(/\s+/g, " ").trim();
    const heading = doc.querySelector("h1, h2, h3")?.textContent?.trim();
    raw.push({ title: titles.get(path) || heading || "", text });
  });

  const chapters = normalizeChapters(raw);
  if (chapters.length === 0) throw new Error("No readable text found in this EPUB (it may be DRM-protected).");
  return { title: meta("title") || file.name.replace(/\.epub$/i, ""), author: meta("creator"), chapters };
}
