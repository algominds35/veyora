import type { Source } from "./model";
import { readRows, type ResidenceReading } from "./rules/residences";

const MAX_ROWS = 2000;

/** RFC 4180 parsing with comma, semicolon or tab separators. */
export function parseCsv(text: string): string[][] {
  const input = text.replace(/^\ufeff/, "");
  const firstLine = input.split(/\r?\n/, 1)[0] ?? "";
  const separator = [",", ";", "\t"].reduce((best, candidate) =>
    firstLine.split(candidate).length > firstLine.split(best).length ? candidate : best,
  );
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < input.length; index += 1) {
    const character = input[index]!;
    if (quoted) {
      if (character === '"' && input[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        cell += character;
      }
    } else if (character === '"' && cell === "") {
      quoted = true;
    } else if (character === separator) {
      row.push(cell);
      cell = "";
    } else if (character === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  if (cell || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export async function readInventory(
  bytes: Uint8Array,
  mimeType: string,
  source: Source,
): Promise<ResidenceReading> {
  let rows: string[][];
  if (mimeType === "text/csv") {
    rows = parseCsv(new TextDecoder().decode(bytes));
  } else {
    const { readSheet } = await import("read-excel-file/node");
    const sheet = await readSheet(Buffer.from(bytes));
    rows = sheet.map((row) => row.map((cell) => (cell === null ? "" : String(cell))));
  }
  return readRows(rows.slice(0, MAX_ROWS), () => source);
}
