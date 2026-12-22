import { DOMParser, type Element } from "@xmldom/xmldom";
import { strFromU8, unzipSync } from "fflate";

export interface Label {
  kind: "number" | "letter";
  value: number;
}

export interface Line {
  label: Label | null;
  text: string;
  /** Pictures as data URLs. */
  images: string[];
}

/** Table rows hold cells, cells hold lines. */
export type Block = { type: "line"; line: Line } | { type: "table"; rows: Line[][][] };

const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};
const MAX_IMAGE_BYTES = 1_500_000;
const MAX_ENTRY_BYTES = 25_000_000;

export function unzip(bytes: Uint8Array, wanted: RegExp) {
  return unzipSync(bytes, {
    filter: (file) => wanted.test(file.name) && file.originalSize < MAX_ENTRY_BYTES,
  });
}

export function parseXml(data: Uint8Array | undefined): Element | null {
  if (!data) return null;
  return new DOMParser().parseFromString(strFromU8(data), "text/xml").documentElement;
}

export function children(element: Element | null | undefined, name?: string): Element[] {
  const out: Element[] = [];
  for (let node = element?.firstChild ?? null; node; node = node.nextSibling) {
    if (node.nodeType !== 1) continue;
    const child = node as Element;
    if (!name || child.localName === name) out.push(child);
  }
  return out;
}

/** Reads an attribute by local name, so the namespace prefix does not matter. */
export function attribute(element: Element | null | undefined, name: string): string | null {
  if (!element) return null;
  for (let i = 0; i < element.attributes.length; i++) {
    const item = element.attributes.item(i);
    if (item && (item.localName ?? item.name) === name) return item.value;
  }
  return null;
}

export function relations(data: Uint8Array | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of children(parseXml(data))) {
    const id = attribute(item, "Id");
    const target = attribute(item, "Target");
    if (id && target) map.set(id, target);
  }
  return map;
}

/** Word stores "1." and "A." as list settings, not text, so they are recounted here. */
function createNumbering(root: Element | null) {
  const formats = new Map<string, Map<number, { format: string; start: number }>>();
  const lists = new Map<string, { abstract: string; restarts: Map<number, number> }>();
  const counters = new Map<string, number[]>();
  const opened = new Set<string>();

  for (const item of children(root, "abstractNum")) {
    const levels = new Map<number, { format: string; start: number }>();
    for (const level of children(item, "lvl")) {
      levels.set(Number(attribute(level, "ilvl")), {
        format: attribute(children(level, "numFmt")[0], "val") ?? "decimal",
        start: Number(attribute(children(level, "start")[0], "val") ?? 1),
      });
    }
    formats.set(attribute(item, "abstractNumId") ?? "", levels);
  }
  for (const item of children(root, "num")) {
    const restarts = new Map<number, number>();
    for (const override of children(item, "lvlOverride")) {
      const start = attribute(children(override, "startOverride")[0], "val");
      if (start) restarts.set(Number(attribute(override, "ilvl")), Number(start));
    }
    lists.set(attribute(item, "numId") ?? "", {
      abstract: attribute(children(item, "abstractNumId")[0], "val") ?? "",
      restarts,
    });
  }

  return (listId: string, level: number): Label | null => {
    const list = lists.get(listId);
    const levels = list && formats.get(list.abstract);
    if (!list || !levels) return null;
    const counter = counters.get(list.abstract) ?? [];
    counters.set(list.abstract, counter);
    if (!opened.has(listId)) {
      opened.add(listId);
      for (const [at, start] of list.restarts) counter[at] = start - 1;
    }
    const { format, start } = levels.get(level) ?? { format: "decimal", start: 1 };
    counter[level] = (counter[level] ?? start - 1) + 1;
    counter.length = level + 1;
    if (/letter$/i.test(format)) return { kind: "letter", value: counter[level] - 1 };
    if (/^decimal/i.test(format)) return { kind: "number", value: counter[level] };
    return null;
  };
}

const SKIP = new Set(["pPr", "rPr", "delText", "instrText", "fldChar", "del", "Fallback", "txbxContent", "ctrlPr"]);

export function readDocx(bytes: Uint8Array): { blocks: Block[]; unreadableImages: number } {
  const files = unzip(bytes, /^word\/(document|numbering|styles)\.xml$|^word\/_rels\/document\.xml\.rels$|^word\/media\//);
  const body = children(parseXml(files["word/document.xml"]), "body")[0];
  if (!body) throw new Error("not a Word document");

  const links = relations(files["word/_rels/document.xml.rels"]);
  const nextLabel = createNumbering(parseXml(files["word/numbering.xml"]));
  let unreadableImages = 0;

  const styleLists = new Map<string, { id: string; level: number }>();
  for (const style of children(parseXml(files["word/styles.xml"]), "style")) {
    const list = children(children(style, "pPr")[0], "numPr")[0];
    const id = attribute(children(list, "numId")[0], "val");
    if (id) {
      styleLists.set(attribute(style, "styleId") ?? "", {
        id,
        level: Number(attribute(children(list, "ilvl")[0], "val") ?? 0),
      });
    }
  }

  function readImage(relationId: string | null, images: string[]) {
    const target = relationId && links.get(relationId);
    if (!target) return;
    const data = files[`word/${target.replace(/^\/?(word\/)?/, "")}`];
    const mime = MIME[target.split(".").pop()?.toLowerCase() ?? ""];
    if (!data || !mime || data.length > MAX_IMAGE_BYTES) {
      unreadableImages++;
      return;
    }
    images.push(`data:${mime};base64,${Buffer.from(data).toString("base64")}`);
  }

  function inline(element: Element, images: string[]): string {
    const name = element.localName ?? "";
    if (SKIP.has(name)) return "";
    if (name === "t") return element.textContent ?? "";
    if (name === "tab") return "\t";
    if (name === "br" || name === "cr") return "\n";
    if (name === "noBreakHyphen") return "-";
    if (name === "blip") {
      readImage(attribute(element, "embed"), images);
      return "";
    }
    if (name === "imagedata") {
      readImage(attribute(element, "id"), images);
      return "";
    }
    const inner = (parent: Element | undefined) =>
      children(parent)
        .map((child) => inline(child, images))
        .join("");
    if (name === "f") {
      const part = (which: string) => inner(children(element, which)[0]).replace(/[()\s]/g, "");
      // The markers become spaces later, but only where the neighbours need one.
      return `\u0001${part("num")}/${part("den")}\u0002`;
    }
    return inner(element);
  }

  function readParagraph(paragraph: Element): Line[] {
    const settings = children(paragraph, "pPr")[0];
    const list = children(settings, "numPr")[0];
    const inherited = styleLists.get(attribute(children(settings, "pStyle")[0], "val") ?? "");
    const listId = attribute(children(list, "numId")[0], "val") ?? inherited?.id;
    const level = Number(attribute(children(list, "ilvl")[0], "val") ?? inherited?.level ?? 0);

    const images: string[] = [];
    const text = inline(paragraph, images)
      .replace(/(\S)\u0001/g, "$1 \u0001")
      .replace(/\u0002(?=[\p{L}\d(])/gu, "\u0002 ")
      .replace(/[\u0001\u0002]/g, "");
    if (!text.trim() && images.length === 0) return [];

    const label = listId && listId !== "0" ? nextLabel(listId, level) : null;
    return text.split("\n").map((part, i) => ({
      label: i === 0 ? label : null,
      text: part,
      images: i === 0 ? images : [],
    }));
  }

  function readLines(parent: Element): Line[] {
    return children(parent).flatMap((child) => {
      if (child.localName === "p") return readParagraph(child);
      if (child.localName === "tbl") return children(child, "tr").flatMap((row) => children(row, "tc").flatMap(readLines));
      return child.localName === "sdt" ? readLines(children(child, "sdtContent")[0] ?? child) : [];
    });
  }

  function readBlocks(parent: Element): Block[] {
    return children(parent).flatMap((child): Block[] => {
      if (child.localName === "p") return readParagraph(child).map((line) => ({ type: "line", line }));
      if (child.localName === "tbl") {
        return [{ type: "table", rows: children(child, "tr").map((row) => children(row, "tc").map(readLines)) }];
      }
      return child.localName === "sdt" ? readBlocks(children(child, "sdtContent")[0] ?? child) : [];
    });
  }

  return { blocks: readBlocks(body), unreadableImages };
}
