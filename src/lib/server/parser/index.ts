import { strFromU8 } from "fflate";
import { COGNITIVE_LEVELS, type Cognitive, type FractionVisual, type ParsedFile, type VisualKind } from "@/lib/types";
import { readDocx, type Block, type Label, type Line } from "./docx";
import { readCsv, readXlsx } from "./sheet";

/** Problems worth telling the teacher about, in plain language. */
export class ParseError extends Error {}

interface Item {
  text: string[];
  options: string[];
  answer: string;
  answerIndex: number | null;
  explanation: string;
  cognitive: Cognitive | null;
  visual: FractionVisual | null;
  images: string[];
}

const newItem = (): Item => ({
  text: [],
  options: [],
  answer: "",
  answerIndex: null,
  explanation: "",
  cognitive: null,
  visual: null,
  images: [],
});

function tidy(text: string): string {
  return text
    .replace(/[ \t]*(?:…[.…]*|\.{3,}…*)/g, " …")
    .replace(/\s+/g, " ")
    // Word formulas often paste as "(1 )/5".
    .replace(/\( ?(\d+) ?\) ?\/ ?\(? ?(\d+) ?\)?/g, "$1/$2")
    .replace(/(?<=[\p{L}\d)]) ([,;:!?]|\.(?!\d))/gu, "$1")
    .trim();
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}<>=/]+/gu, " ").trim();

const letterIndex = (letter: string) => letter.toUpperCase().charCodeAt(0) - 65;

function cognitiveOf(text: string): Cognitive | null {
  const found = /C\s?([1-6])/i.exec(text);
  return found ? COGNITIVE_LEVELS[Number(found[1]) - 1] : null;
}

/* ---------- Numbered and lettered lines ---------- */

function typedLabel(text: string): { label: Label; rest: string } | null {
  const number = /^\s*(\d{1,3})\s*[.)]\s*(?!\d)([\s\S]*)$/.exec(text);
  if (number) return { label: { kind: "number", value: Number(number[1]) }, rest: number[2] };
  const letter = /^\s*(\*?)\s*\(?([A-Ea-e])\s*[.)]\s*([\s\S]*)$/.exec(text);
  if (letter) return { label: { kind: "letter", value: letterIndex(letter[2]) }, rest: letter[1] + letter[3] };
  return null;
}

/** Finds "A. satu  B. dua  C. tiga" written on one line. */
function splitInlineOptions(text: string): { stem: string; options: string[] } | null {
  const marks: RegExpMatchArray[] = [];
  for (const mark of text.matchAll(/(?:^|\s)\(?([A-Ea-e])\s*[.)]\s*/g)) {
    if (letterIndex(mark[1]) === marks.length) marks.push(mark);
  }
  if (marks.length < 2) return null;
  const options = marks.map((mark, i) => text.slice(mark.index! + mark[0].length, marks[i + 1]?.index).trim());
  return { stem: text.slice(0, marks[0].index).trim(), options };
}

const META = /^(kunci(?: jawaban)?|jawaban(?: benar)?|pembahasan|penjelasan|level(?: kognitif)?)\s*[:=]\s*(.*)$/i;

function fromLines(lines: Line[]): { title: string; items: Item[] } {
  const items: Item[] = [];
  let title = "";
  let waiting: string[] = [];

  for (const line of lines) {
    const typed = line.label ? null : typedLabel(line.text);
    const label = line.label ?? typed?.label ?? null;
    const text = tidy(typed?.rest ?? line.text);
    const current = items[items.length - 1];

    const meta = !line.label && current ? META.exec(text) : null;
    if (meta) {
      if (/^(kunci|jawaban)/i.test(meta[1])) current.answer = meta[2];
      else if (/^level/i.test(meta[1])) current.cognitive = cognitiveOf(meta[2]);
      else current.explanation = meta[2];
    } else if (label?.kind === "number") {
      const item = newItem();
      const inline = splitInlineOptions(text);
      item.text.push(inline?.stem ?? text);
      item.options.push(...(inline?.options ?? []));
      item.images.push(...line.images);
      // A picture between two questions belongs to the one that mentions it.
      if (waiting.length) (/gambar/i.test(text) || !current ? item : current).images.push(...waiting);
      waiting = [];
      items.push(item);
    } else if (label?.kind === "letter" && current) {
      const inline = splitInlineOptions(`${String.fromCharCode(65 + label.value)}. ${text}`);
      const added = inline && current.options.length === 0 ? inline.options : [text];
      for (const option of added) {
        if (/^\*|\*$|\(benar\)$/i.test(option)) current.answerIndex = current.options.length;
        current.options.push(option.replace(/^\*\s*|\s*\*$|\s*\(benar\)$/gi, ""));
      }
      current.images.push(...line.images);
    } else if (current && current.options.length === 0) {
      const inline = splitInlineOptions(text);
      if (inline) current.options.push(...inline.options);
      if (inline ? inline.stem : text) current.text.push(inline?.stem ?? text);
      current.images.push(...line.images);
    } else if (current) {
      if (text) current.options[current.options.length - 1] += ` ${text}`;
      waiting.push(...line.images);
    } else {
      title ||= text;
      waiting.push(...line.images);
    }
  }
  items[items.length - 1]?.images.push(...waiting);
  return { title, items };
}

/** Fallback for text pasted from Word, where the list numbers disappear. */
function fromUnlabelled(text: string): { title: string; items: Item[] } {
  const items: Item[] = [];
  let title = "";
  let stem: string[] = [];
  let open: Item | null = null;
  for (const segment of text.split(/[\t\n\r]+/).map(tidy).filter(Boolean)) {
    if (open && open.options.length < 4) {
      open.options.push(segment);
      continue;
    }
    if (items.length === 0 && stem.length === 0 && /^soal\b/i.test(segment) && !/…$/.test(segment)) {
      title = segment;
      continue;
    }
    stem.push(segment);
    if (/(…|\?|:|adalah|yaitu|disebut|ialah|dengan|sebesar)$/i.test(segment) && segment.length > 12) {
      open = { ...newItem(), text: stem };
      items.push(open);
      stem = [];
    }
  }
  return { title, items: items.filter((item) => item.options.length >= 2) };
}

/* ---------- Answer key and question grid sections ---------- */

type Section = "soal" | "kisi" | "kunci" | "lain";

const HEADINGS: [Section, RegExp][] = [
  ["kisi", /KISI\s*[-–]?\s*KISI|(?:^|\n)\s*kisi\s*[-–]?\s*kisi[^\n]*(?=\n|$)/i],
  ["kunci", /KUNCI\s+JAWABAN(?!\s*[:=])|(?:^|\n)\s*kunci(?:\s+jawaban)?\s*:?\s*(?=\n|$)/i],
  ["lain", /PEDOMAN\s+PENSKORAN|(?:^|\n)\s*(?:pedoman|rubrik)[^\n]*(?=\n|$)/i],
];

function headingOf(text: string): Section | null {
  if (text.length > 60) return null;
  for (const [section, pattern] of HEADINGS) if (pattern.exec(text)?.index === 0) return section;
  return null;
}

function cutSections(text: string): Record<Section, string> {
  const cuts = HEADINGS.flatMap(([section, pattern]) => {
    const found = pattern.exec(text);
    return found ? [{ section, start: found.index, end: found.index + found[0].length }] : [];
  }).sort((a, b) => a.start - b.start);
  const result: Record<Section, string> = { soal: text.slice(0, cuts[0]?.start), kisi: "", kunci: "", lain: "" };
  cuts.forEach((cut, i) => (result[cut.section] = text.slice(cut.end, cuts[i + 1]?.start)));
  return result;
}

function applyKeyText(items: Item[], text: string) {
  const marks: RegExpMatchArray[] = [];
  for (const mark of text.matchAll(/(?:^|\s)(\d{1,3})\s*[.):\-–]?\s*\(?([A-Ea-e])(?=[.)\s]|$)[.)]?/g)) {
    if (Number(mark[1]) === marks.length + 1) marks.push(mark);
  }
  marks.forEach((mark, i) => {
    const item = items[i];
    if (!item) return;
    item.answer ||= mark[2];
    const rest = text.slice(mark.index! + mark[0].length, marks[i + 1]?.index);
    item.explanation ||= tidy(rest.split(/[\t\n]/).slice(1).join(" "));
  });
}

function applyLevelText(items: Item[], text: string) {
  for (const found of text.matchAll(/(?:^|\s)(\d{1,3})\s+(C[1-6])\b/g)) {
    const item = items[Number(found[1]) - 1];
    if (item) item.cognitive ??= cognitiveOf(found[2]);
  }
}

/* ---------- Tables ---------- */

const cellText = (cell: Line[]) =>
  cell
    .map(({ label, text }) => (label ? `${label.kind === "number" ? label.value : String.fromCharCode(65 + label.value)}. ${text}` : text))
    .join("\n")
    .trim();

function findHeader(rows: string[][], ...patterns: RegExp[]): { row: number; columns: number[] } | null {
  for (let row = 0; row < Math.min(rows.length, 4); row++) {
    const columns = patterns.map((pattern) => rows[row].findIndex((cell) => pattern.test(cell.trim())));
    if (columns[0] >= 0 && columns[1] >= 0) return { row, columns };
  }
  return null;
}

function numbersIn(text: string): number[] {
  return [...text.matchAll(/(\d+)(?:\s*[-–]\s*(\d+))?/g)].flatMap(([, from, to]) =>
    Array.from({ length: to ? Math.min(60, Number(to) - Number(from) + 1) : 1 }, (_, i) => Number(from) + i),
  );
}

/** Returns true when the table was an answer key or a question grid. */
function applyTable(items: Item[], rows: string[][]): boolean {
  const key = findHeader(rows, /^no(mor)?\b/i, /jawaban|kunci/i, /pembahasan|penjelasan|alasan/i);
  if (key && !rows[key.row].some((cell) => /^(soal|pertanyaan)$/i.test(cell.trim()))) {
    const [number, answer, explanation] = key.columns;
    rows.slice(key.row + 1).forEach((row, i) => {
      const item = items[(numbersIn(row[number] ?? "")[0] ?? i + 1) - 1];
      if (!item) return;
      item.answer = tidy(row[answer] ?? "");
      if (explanation >= 0) item.explanation = tidy(row[explanation] ?? "");
    });
    return true;
  }
  const grid = findHeader(rows, /nomor|^no\.?\s*soal/i, /level|ranah|kognitif/i);
  if (grid) {
    for (const row of rows.slice(grid.row + 1)) {
      for (const number of numbersIn(row[grid.columns[0]] ?? "")) {
        const item = items[number - 1];
        if (item) item.cognitive = cognitiveOf(row[grid.columns[1]] ?? "");
      }
    }
    return true;
  }
  return false;
}

const VISUAL_WORDS: Record<string, VisualKind> = { pizza: "pizza", cokelat: "cokelat", coklat: "cokelat", lingkaran: "lingkaran" };

function visualOf(text: string): FractionVisual | null {
  const found = /(pizza|cokelat|coklat|lingkaran)\s+(\d{1,2})\s*\/\s*(\d{1,2})/i.exec(text);
  return found ? checkedVisual(VISUAL_WORDS[found[1].toLowerCase()], Number(found[3]), Number(found[2])) : null;
}

function checkedVisual(kind: VisualKind, parts: number, shaded: number): FractionVisual | null {
  return parts >= 2 && parts <= 16 && shaded >= 0 && shaded <= parts ? { kind, parts, shaded } : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "mei|may", "jun", "jul", "agu|aug|ags", "sep", "okt|oct", "nov", "des|dec"];

function undate(value: string): string {
  const found = /^(\d{1,2})[- ]([a-z]{3})[a-z]*$/i.exec(value.trim());
  const month = found ? MONTHS.findIndex((names) => new RegExp(`^(${names})$`, "i").test(found[2])) : -1;
  return found && month >= 0 ? `\u0001${Number(found[1])}/${month + 1}` : value;
}

function fromTable(source: string[][], notes: string[]): Item[] {
  const rows = source.map((row) => row.map(undate));
  const at = rows.findIndex((row) => row.some((cell) => /^(teks |butir )?(soal|pertanyaan|question)$/i.test(cell.trim())));
  if (at < 0) return [];
  const find = (pattern: RegExp) => rows[at].findIndex((cell) => pattern.test(cell.trim()));
  const columns = {
    text: find(/^(teks |butir )?(soal|pertanyaan|question)$/i),
    options: ["a", "b", "c", "d", "e"].map((l) => find(new RegExp(`^((pilihan|opsi|option|jawaban)\\s*)?${l}$`, "i"))).filter((i) => i >= 0),
    answer: find(/^(kunci( jawaban)?|jawaban( benar)?|answer|correct)$/i),
    explanation: find(/^(pembahasan|penjelasan|explanation)$/i),
    cognitive: find(/^(level|ranah|tingkat|cognitive)/i),
    visual: find(/^(gambar|visual|figure)$/i),
  };
  if (rows.some((row) => row.some((cell) => cell.includes("\u0001")))) {
    notes.push("Excel mengubah beberapa pecahan menjadi tanggal. Sudah dikembalikan ke pecahan, tetapi periksa lagi pilihannya.");
  }
  const read = (row: string[], column: number) => (column >= 0 ? tidy((row[column] ?? "").replace(/\u0001|^'(?=\d)/g, "")) : "");
  return rows
    .slice(at + 1)
    .map((row) => ({
      ...newItem(),
      text: [read(row, columns.text)],
      options: columns.options.map((column) => read(row, column)).filter(Boolean),
      answer: read(row, columns.answer),
      explanation: read(row, columns.explanation),
      cognitive: cognitiveOf(read(row, columns.cognitive)),
      visual: visualOf(read(row, columns.visual)),
    }))
    .filter((item) => item.text[0]);
}

/* ---------- JSON ---------- */

function fromJson(text: string): { title: string; items: Item[] } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ParseError("Berkas JSON ini rusak atau tidak lengkap.");
  }
  const root = (Array.isArray(data) ? { soal: data } : (data ?? {})) as Record<string, unknown>;
  const list = [root.soal, root.questions, root.pertanyaan].find(Array.isArray) ?? [];
  const items = (list as unknown[]).map((entry) => {
    const source = (entry ?? {}) as Record<string, unknown>;
    const pick = (...keys: string[]) => keys.map((key) => source[key]).find((value) => value !== undefined && value !== null);
    const answer = pick("jawaban", "kunci", "answer", "correctIndex");
    const options = pick("pilihan", "opsi", "options");
    return {
      ...newItem(),
      text: [tidy(String(pick("soal", "pertanyaan", "text", "question") ?? ""))],
      options: Array.isArray(options) ? options.map((option) => tidy(String(option))) : [],
      answer: typeof answer === "string" ? answer : "",
      answerIndex: typeof answer === "number" ? answer : null,
      explanation: tidy(String(pick("pembahasan", "penjelasan", "explanation") ?? "")),
      cognitive: cognitiveOf(String(pick("level", "cognitive") ?? "")),
      visual: visualOf(String(pick("gambar", "visual") ?? "")),
    };
  });
  return { title: String(root.judul ?? root.title ?? ""), items: items.filter((item) => item.text[0]) };
}

/* ---------- Finishing ---------- */

const COUNT_WORDS = ["nol", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan", "sepuluh"];

/** "Gambar pizza dibagi menjadi 6 bagian … satu bagian diwarnai" is enough to redraw the picture. */
function guessVisual(text: string, explanation: string): FractionVisual | null {
  const parts = /(pizza|cokelat|coklat|lingkaran)[^.]*?(\d{1,2}) bagian/i.exec(explanation);
  if (!parts || !/gambar/i.test(text)) return null;
  const shaded = /(\d{1,2}|[a-z]+) bagian (?:yang )?(?:di)?(?:warnai|berwarna|arsir)/i.exec(explanation)?.[1].toLowerCase();
  const word = shaded ? COUNT_WORDS.indexOf(shaded) : -1;
  return checkedVisual(VISUAL_WORDS[parts[1].toLowerCase()], Number(parts[2]), word >= 0 ? word : Number(shaded ?? 1) || 1);
}

function resolveAnswer(item: Item): number | null {
  const { answer, options } = item;
  if (item.answerIndex !== null) return item.answerIndex < options.length ? item.answerIndex : null;
  const exact = options.findIndex((option) => plain(option) === plain(answer));
  if (answer && exact >= 0) return exact;
  const letter = /^\(?([A-Ea-e])(?=[.)\s:]|$)/.exec(answer.trim());
  return letter && letterIndex(letter[1]) < options.length ? letterIndex(letter[1]) : null;
}

const listed = (numbers: number[]) => `Soal ${numbers.join(", ")}`;

function finish(title: string, items: Item[], notes: string[]): ParsedFile {
  const guessed: number[] = [];
  const keyless: number[] = [];
  const short: number[] = [];
  const pictureless: number[] = [];

  const questions = items.slice(0, 50).map((item, i) => {
    const text = tidy(item.text.join(" "));
    const options = item.options.map(tidy).filter(Boolean).slice(0, 5);
    const correctIndex = resolveAnswer({ ...item, options });
    const image = item.images[0] ?? null;
    let visual = image ? null : item.visual;
    if (!image && !visual) {
      visual = guessVisual(text, item.explanation);
      if (visual) guessed.push(i + 1);
      else if (/gambar/i.test(text)) pictureless.push(i + 1);
    }
    if (options.length < 2) short.push(i + 1);
    else if (correctIndex === null) keyless.push(i + 1);
    return { text, options, correctIndex, explanation: tidy(item.explanation), cognitive: item.cognitive, visual, image };
  });

  if (items.length > 50) notes.push(`Berkas berisi ${items.length} soal. Hanya 50 soal pertama yang dipakai.`);
  if (keyless.length) notes.push(`${listed(keyless)}: kunci jawaban tidak ditemukan. Pilih jawaban yang benar.`);
  if (short.length) notes.push(`${listed(short)}: pilihan jawabannya kurang dari dua.`);
  if (guessed.length) notes.push(`${listed(guessed)}: gambar dibuat ulang dari pembahasan. Periksa apakah sudah sesuai.`);
  if (pictureless.length) notes.push(`${listed(pictureless)}: menyebut gambar, tetapi gambarnya tidak terbaca. Pilih atau unggah gambarnya.`);
  return { title: tidy(title).slice(0, 80), questions, notes };
}

function parseText(text: string, notes: string[] = []): ParsedFile {
  const sections = cutSections(text.replace(/\r\n?/g, "\n"));
  const lines = sections.soal.split("\n").filter((line) => line.trim());
  let result = fromLines(lines.map((line) => ({ label: null, text: line, images: [] })));
  if (!result.items.some((item) => item.options.length > 1)) result = fromUnlabelled(sections.soal);
  applyKeyText(result.items, sections.kunci);
  applyLevelText(result.items, sections.kisi);
  return finish(result.title, result.items, notes);
}

function parseDocx(bytes: Uint8Array): ParsedFile {
  const { blocks, unreadableImages } = readDocx(bytes);
  const notes: string[] = [];
  if (unreadableImages) notes.push(`${unreadableImages} gambar di dokumen tidak bisa dibaca. Unggah ulang sebagai PNG atau JPG.`);

  const lines: Line[] = [];
  const tables: string[][][] = [];
  const loose: Record<Section, string[]> = { soal: [], kisi: [], kunci: [], lain: [] };
  let section: Section = "soal";
  for (const block of blocks as Block[]) {
    if (block.type === "table") {
      const rows = block.rows.map((row) => row.map(cellText));
      const isData = applyTable([], rows) || fromTable(rows, []).length > 0;
      if (isData) tables.push(rows);
      else if (section === "soal") lines.push(...block.rows.flat(2));
      continue;
    }
    const heading = block.line.label ? null : headingOf(block.line.text.trim());
    if (heading) section = heading;
    else if (section === "soal") lines.push(block.line);
    else loose[section].push(cellText([block.line]));
  }

  let { title, items } = fromLines(lines);
  if (!items.some((item) => item.options.length > 1)) {
    const table = tables.map((rows) => fromTable(rows, notes)).find((found) => found.length > 0);
    ({ title, items } = table ? { title, items: table } : fromUnlabelled(lines.map((line) => line.text).join("\n")));
  }
  for (const rows of tables) applyTable(items, rows);
  applyKeyText(items, loose.kunci.join("\n"));
  applyLevelText(items, loose.kisi.join("\n"));
  return finish(title, items, notes);
}

export function parseQuestionText(text: string): ParsedFile {
  const result = parseText(text);
  if (result.questions.length === 0) {
    throw new ParseError("Belum ada soal yang terbaca. Beri nomor pada soal (1.) dan huruf pada pilihan (A.).");
  }
  return result;
}

export function parseQuestionFile(name: string, bytes: Uint8Array): ParsedFile {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  const notes: string[] = [];
  let result: ParsedFile;
  try {
    if (extension === "docx") result = parseDocx(bytes);
    else if (extension === "xlsx") result = finish("", fromTable(readXlsx(bytes), notes), notes);
    else {
      const text = strFromU8(bytes).replace(/^\uFEFF/, "");
      if (extension === "csv") result = finish("", fromTable(readCsv(text), notes), notes);
      else if (extension === "json") {
        const { title, items } = fromJson(text);
        result = finish(title, items, notes);
      } else if (extension === "txt") result = parseText(text);
      else if (extension === "doc" || extension === "xls") {
        throw new ParseError(`Format .${extension} lama belum didukung. Simpan ulang sebagai .${extension}x, lalu unggah lagi.`);
      } else throw new ParseError("Format ini belum didukung. Gunakan .docx, .xlsx, .csv, .txt, atau .json.");
    }
  } catch (error) {
    if (error instanceof ParseError) throw error;
    throw new ParseError("Berkas tidak bisa dibuka. Pastikan berkasnya tidak rusak dan tidak diberi kata sandi.");
  }
  if (result.questions.length === 0) {
    throw new ParseError("Tidak ada soal yang terbaca di berkas ini. Bandingkan susunannya dengan contoh berkas.");
  }
  if (!result.title) result.title = name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 80);
  return result;
}
