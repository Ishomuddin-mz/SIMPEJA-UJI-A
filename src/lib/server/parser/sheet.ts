import { attribute, children, parseXml, relations, unzip } from "./docx";

/** Splits CSV text, detecting comma, semicolon (Indonesian Excel) or tab. */
export function readCsv(text: string): string[][] {
  const head = text.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = [";", "\t", ","].reduce((best, d) => (head.split(d).length > head.split(best).length ? d : best), ",");
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === delimiter || c === "\n") {
      rows[rows.length - 1].push(cell.replace(/\r$/, ""));
      cell = "";
      if (c === "\n") rows.push([]);
    } else cell += c;
  }
  rows[rows.length - 1].push(cell.replace(/\r$/, ""));
  return rows.filter((row) => row.some((value) => value.trim()));
}

function columnIndex(reference: string): number {
  let index = 0;
  for (const letter of reference.replace(/\d+$/, "")) index = index * 26 + letter.charCodeAt(0) - 64;
  return index - 1;
}

export function readXlsx(bytes: Uint8Array): string[][] {
  const files = unzip(bytes, /^xl\/(workbook|sharedStrings|styles)\.xml$|^xl\/_rels\/workbook\.xml\.rels$|^xl\/worksheets\/[^/]+\.xml$/);
  const workbook = parseXml(files["xl/workbook.xml"]);
  if (!workbook) throw new Error("not an Excel workbook");

  const firstSheet = children(children(workbook, "sheets")[0], "sheet")[0];
  const target = relations(files["xl/_rels/workbook.xml.rels"]).get(attribute(firstSheet, "id") ?? "");
  const path = target ? `xl/${target.replace(/^\/?(xl\/)?/, "")}` : "xl/worksheets/sheet1.xml";

  const strings = children(parseXml(files["xl/sharedStrings.xml"]), "si").map((item) =>
    children(item)
      .flatMap((part) => (part.localName === "t" ? [part] : part.localName === "r" ? children(part, "t") : []))
      .map((part) => part.textContent ?? "")
      .join(""),
  );

  const styles = parseXml(files["xl/styles.xml"]);
  const dateFormats = new Set(["14", "15", "16", "17"]);
  for (const format of children(children(styles, "numFmts")[0], "numFmt")) {
    const code = (attribute(format, "formatCode") ?? "").replace(/"[^"]*"|\[[^\]]*\]/g, "");
    if (/[dy]/i.test(code)) dateFormats.add(attribute(format, "numFmtId") ?? "");
  }
  const dateStyles = children(children(styles, "cellXfs")[0], "xf").map((xf) => dateFormats.has(attribute(xf, "numFmtId") ?? ""));

  return children(children(parseXml(files[path]), "sheetData")[0], "row")
    .map((row) => {
      const cells: string[] = [];
      for (const cell of children(row, "c")) {
        const type = attribute(cell, "t");
        const raw = children(cell, "v")[0]?.textContent ?? "";
        let value = raw;
        if (type === "s") value = strings[Number(raw)] ?? "";
        else if (type === "inlineStr") value = children(children(cell, "is")[0], "t").map((t) => t.textContent ?? "").join("");
        else if (raw && dateStyles[Number(attribute(cell, "s") ?? -1)]) {
          // Excel turned a typed fraction such as 1/8 into "1 August". Undo it as day/month.
          const date = new Date(Date.UTC(1899, 11, 30) + Number(raw) * 86_400_000);
          value = `\u0001${date.getUTCDate()}/${date.getUTCMonth() + 1}`;
        }
        cells[columnIndex(attribute(cell, "r") ?? "A1")] = value;
      }
      return Array.from(cells, (value) => value ?? "");
    })
    .filter((row) => row.some((value) => value.trim()));
}
