import type { Availability } from "@/engine/schema";
import { slugId, type ConfidenceLevel, type ModelResidence, type Source } from "../model";
import { columnBelow, linesOf, type PageLayout, type Segment } from "../pdf/layout";
import {
  areaUnitIn,
  COUNT_PATTERN,
  currencyIn,
  isPriceOnRequest,
  levelIn,
  parseArea,
  parseAvailability,
  parseCount,
  parseMoney,
  parseNumber,
  squash,
  toSqm,
  type AreaUnit,
} from "../vocabulary";

export type ResidenceReading = {
  residences: ModelResidence[];
  areaUnit: AreaUnit | null;
};

type Details = Partial<
  Pick<
    ModelResidence,
    | "typeLabel"
    | "building"
    | "level"
    | "bedrooms"
    | "bathrooms"
    | "interiorSqm"
    | "exteriorSqm"
    | "price"
    | "currency"
    | "priceOnRequest"
    | "availability"
  >
> & { unsure?: boolean; unit?: AreaUnit };

type Column =
  | "unit"
  | "name"
  | "type"
  | "building"
  | "level"
  | "bedrooms"
  | "bathrooms"
  | "interior"
  | "exterior"
  | "price"
  | "currency"
  | "availability";

const HEADERS: Array<[Column, RegExp]> = [
  ["currency", /^currency$/i],
  ["availability", /^(?:status|availability)$/i],
  ["price", /\b(?:price|asking|guide)\b/i],
  ["bedrooms", /^(?:no\.? of )?bed(?:room)?s?\b/i],
  ["bathrooms", /^(?:no\.? of )?bath(?:room)?s?\b/i],
  ["exterior", /\b(?:exterior|external|terrace|balcony|garden|outdoor)\b/i],
  ["interior", /\b(?:interior|internal|gia|nia|area|size|living)\b|^(?:sq\.?\s?(?:m|ft)|sqm|sqft|m2|m²)\.?$/i],
  ["building", /^(?:building|tower|block)(?: name)?$/i],
  ["level", /^(?:floor|level|storey|story)(?: (?:no\.?|number))?$/i],
  ["type", /\b(?:type|layout)\b/i],
  ["name", /^(?:residence |unit )?name$/i],
  ["unit", /^(?:unit|residence|apartment|apt|villa|plot|home|house|no|number|ref(?:erence)?|unit id)\b/i],
];

function columnFor(header: string): Column | null {
  return HEADERS.find(([, pattern]) => pattern.test(squash(header)))?.[0] ?? null;
}

const HOME = "villa|residence|apartment|apt|unit|penthouse|townhouse|house|plot|suite|loft|duplex";
const HOME_HEADING = new RegExp(
  `^(${HOME})\\.?\\s+(?:no\\.?\\s*)?([A-Z]{0,3}-?\\d{1,4}[A-Z]?|[A-Z]{1,2})$`,
  "i",
);

function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
}

export function residenceIdentity(raw: string): { unitNumber: string; name: string } {
  const text = squash(raw);
  const heading = text.match(HOME_HEADING);
  if (heading) {
    const noun = /^(?:apt|unit)$/i.test(heading[1]!) ? "Residence" : titleCase(heading[1]!);
    return { unitNumber: heading[2]!.toUpperCase(), name: `${noun} ${heading[2]!.toUpperCase()}` };
  }
  const isCode = /^[\w-]{1,6}$/.test(text) || /^(?=.*\d)[A-Z0-9][A-Z0-9./-]{1,11}$/i.test(text);
  return { unitNumber: text, name: isCode ? `Residence ${text}` : text };
}

export function unitKey(unitNumber: string): string {
  return unitNumber.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Two buildings may both have a 3B, so the building is part of what identifies a home. */
export function residenceKey({ building, unitNumber }: Pick<ModelResidence, "building" | "unitNumber">): string {
  return building ? `${unitKey(building)}/${unitKey(unitNumber)}` : unitKey(unitNumber);
}

function compact<T extends Record<string, unknown>>(record: T): T {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined && value !== null && value !== ""),
  ) as T;
}

function buildResidence(
  identity: { unitNumber: string; name: string },
  details: Details,
  source: Source,
): ModelResidence {
  const { unsure, unit: _unit, ...facts } = details;
  void _unit;
  const confidence: ConfidenceLevel = unsure ? "uncertain" : "supported";
  return compact({
    id: slugId("residence", [facts.building, identity.name].filter(Boolean).join(" ")),
    ...identity,
    ...facts,
    source,
    confidence,
  });
}

function readCell(column: Column, header: string, cell: string): Details {
  const value = squash(cell);
  if (!value || /^(?:-|–|—|n\/a|tbc|tba)$/i.test(value)) {
    return {};
  }
  switch (column) {
    case "type":
      return { typeLabel: value };
    case "building":
      return { building: value };
    case "level": {
      const level = /^-?\d+$/.test(value) ? Number(value) : /^g(?:round)?$/i.test(value) ? 0 : levelIn(value);
      return level === null ? { unsure: true } : { level };
    }
    case "bedrooms": {
      const count = /studio/i.test(value) ? 0 : parseCount(value.split(" ")[0]!);
      return count === null || !Number.isInteger(count) ? { unsure: true } : { bedrooms: count };
    }
    case "bathrooms": {
      const count = parseCount(value.split(" ")[0]!);
      return count === null ? { unsure: true } : { bathrooms: count };
    }
    case "interior":
    case "exterior": {
      const own = parseArea(value);
      const unit = own?.unit ?? areaUnitIn(header);
      const number = own ? null : parseNumber(value);
      const sqm = own?.sqm ?? (unit && number ? toSqm(number, unit) : null);
      if (!sqm || !unit) {
        return { unsure: true };
      }
      return column === "interior" ? { interiorSqm: sqm, unit } : { exteriorSqm: sqm, unit };
    }
    case "price": {
      if (isPriceOnRequest(value)) {
        return { priceOnRequest: true };
      }
      const own = parseMoney(value);
      if (own) {
        return { price: own.amount, currency: own.currency, unsure: !own.certain || undefined };
      }
      const amount = parseNumber(value);
      const currency = currencyIn(header);
      if (amount === null) {
        const availability = parseAvailability(value);
        return availability ? { availability } : { unsure: true };
      }
      return { price: amount, currency: currency?.code, unsure: !currency?.certain || undefined };
    }
    case "currency": {
      const currency = currencyIn(value);
      return currency ? { currency: currency.code } : { unsure: true };
    }
    case "availability": {
      const availability: Availability | null = parseAvailability(value);
      return availability ? { availability } : { unsure: true };
    }
    default:
      return {};
  }
}

function mergeDetails(parts: Details[]): Details {
  const merged: Details = Object.assign({}, ...parts.map((part) => compact(part)));
  merged.unsure = parts.some((part) => part.unsure) || undefined;
  // A separate currency column settles a price that had no currency of its own.
  if (merged.price !== undefined && !merged.currency) {
    merged.unsure = true;
  }
  return merged;
}

/** Reads a header row followed by data rows; shared by brochures and inventory files. */
export function readRows(rows: string[][], sourceFor: (row: number) => Source): ResidenceReading {
  let columns: Array<{ column: Column; header: string } | null> = [];
  let unit: AreaUnit | null = null;
  const residences: ModelResidence[] = [];

  rows.forEach((row, rowIndex) => {
    const headers = row.map((cell) => {
      const column = columnFor(cell);
      return column && !/\d/.test(cell.replace(/m2|ft2/gi, "")) ? { column, header: cell } : null;
    });
    if (headers.filter(Boolean).length >= 3 && headers.some((entry) => entry?.column === "unit" || entry?.column === "name")) {
      columns = headers;
      return;
    }
    const unitIndex = columns.findIndex((entry) => entry?.column === "unit");
    const nameIndex = columns.findIndex((entry) => entry?.column === "name");
    const label = squash(row[unitIndex >= 0 ? unitIndex : nameIndex] ?? "");
    if (!label || label.length > 40 || row.filter((cell) => squash(cell)).length < 2) {
      return;
    }
    // An area given in two units is read from the first of them.
    const seen = new Set<Column>();
    const details = mergeDetails(
      columns.flatMap((entry, index) => {
        if (!entry || (seen.has(entry.column) && squash(row[index] ?? ""))) return [];
        seen.add(entry.column);
        return [readCell(entry.column, entry.header, row[index] ?? "")];
      }),
    );
    unit ??= details.unit ?? null;
    const identity = residenceIdentity(label);
    const givenName = nameIndex >= 0 ? squash(row[nameIndex] ?? "") : "";
    residences.push(
      buildResidence({ ...identity, name: givenName || identity.name }, details, sourceFor(rowIndex)),
    );
  });
  return { residences, areaUnit: unit };
}

const sameSize = (segments: Segment[], reference: Segment) =>
  segments.filter((segment) => segment.height < reference.height * 1.7);

/** Header rows of the tables on a page. Two lists set side by side are two tables. */
function tableHeaders(page: PageLayout): Segment[][] {
  const isHeader = (line: Segment[]) => {
    const columns = line.map((segment) => columnFor(segment.text));
    return columns.filter(Boolean).length >= 3 && columns.includes("unit");
  };
  const middle = (segment: Segment) => segment.y + segment.height / 2;
  const lines = page.segments
    .filter((segment) => columnFor(segment.text) === "unit")
    .map((start) => {
      const line = sameSize(page.segments, start)
        .filter((segment) => Math.abs(middle(segment) - middle(start)) < start.height * 0.6)
        .sort((a, b) => a.x - b.x);
      // A row of the table next to this one may sit level with the header, and rows hold numbers.
      const isValue = (segment: Segment) => !columnFor(segment.text) && /\d/.test(segment.text);
      const at = line.indexOf(start);
      const end = line.findIndex((segment, index) => index > at && isValue(segment));
      return line.slice(line.findLastIndex((segment, index) => index < at && isValue(segment)) + 1, end < 0 ? undefined : end);
    });
  return lines.filter((line, index) => lines.findIndex((other) => other[0] === line[0]) === index).flatMap((line) => {
    const first = line.findIndex((segment) => columnFor(segment.text));
    const last = line.findLastIndex((segment) => columnFor(segment.text));
    const gaps = line.slice(1).map((segment, index) => segment.x - line[index]!.x - line[index]!.width);
    const usual = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? 0;
    const groups: Segment[][] = [];
    line.slice(first, last + 1).forEach((segment, index) => {
      if (index === 0 || gaps[first + index - 1]! > Math.max(60, usual * 4)) groups.push([]);
      groups.at(-1)!.push(segment);
    });
    const separate = groups.filter(isHeader);
    return groups.length > 1 && separate.length > 0 ? separate : isHeader(line) ? [line] : [];
  });
}

/** Assigns each cell to the header it sits under, so empty cells stay empty. */
export function pageTables(page: PageLayout): string[][][] {
  const headers = tableHeaders(page);
  const edgesOf = (header: Segment[]) => [header[0]!.x, header.at(-1)!.x + header.at(-1)!.width] as const;
  return headers.map((header) => {
    const [left, right] = edgesOf(header);
    const margin = 14;
    const within = (segment: Segment) =>
      headers.length === 1 || (segment.x + segment.width > left - margin && segment.x < right + margin);
    const next = headers.find((other) => {
      const [otherLeft, otherRight] = edgesOf(other);
      return other[0]!.y > header[0]!.y + 1 && otherLeft < right && otherRight > left;
    });
    const rows = linesOf(sameSize(page.segments, header[0]!).filter(within)).filter(
      (line) => line[0]!.y > header[0]!.y + 1 && (!next || line[0]!.y < next[0]!.y - 1),
    );
    const edges = header.slice(1).map((segment, index) => {
      const previous = header[index]!;
      return (previous.x + previous.width + segment.x) / 2;
    });
    const place = (line: Segment[]) => {
      const cells = header.map(() => "");
      for (const segment of line) {
        const centre = segment.x + Math.min(segment.width, 24) / 2;
        const column = edges.findIndex((edge) => centre < edge);
        const index = column < 0 ? header.length - 1 : column;
        cells[index] = squash(`${cells[index]} ${segment.text}`);
      }
      return cells;
    };
    return [header.map((segment) => segment.text), ...rows.map(place)];
  });
}

export function readDetailLine(line: string): Details {
  const text = squash(line);
  const bedrooms = text.match(new RegExp(`\\b(${COUNT_PATTERN})[\\s-]*(?:double\\s+)?bed(?:room)?s?\\b`, "i"));
  const bathrooms = text.match(new RegExp(`\\b(${COUNT_PATTERN})[\\s-]*bath(?:room)?s?\\b`, "i"));
  const details: Details = {};
  if (bedrooms) {
    details.bedrooms = parseCount(bedrooms[1]!) ?? undefined;
  } else if (/^studio\b/i.test(text)) {
    details.bedrooms = 0;
  }
  if (bathrooms) {
    details.bathrooms = parseCount(bathrooms[1]!) ?? undefined;
  }
  for (const part of text.split(/\s[·|•]\s|,\s(?=[A-Za-z])/)) {
    const area = parseArea(part);
    if (area) {
      details.unit = area.unit;
      if (/\b(?:terrace|balcony|garden|exterior|external|outdoor|plot)\b/i.test(part)) {
        details.exteriorSqm = area.sqm;
      } else {
        details.interiorSqm = area.sqm;
      }
      continue;
    }
    if (isPriceOnRequest(part)) {
      details.priceOnRequest = true;
      continue;
    }
    const money = parseMoney(part);
    if (money) {
      details.price = money.amount;
      details.currency = money.currency;
      details.unsure = !money.certain || undefined;
    }
    const availability = parseAvailability(part.replace(/^status:?\s*/i, ""));
    if (availability) {
      details.availability = availability;
    }
    const level = /^(?:floor|level|\d+(?:st|nd|rd|th))\b/i.test(part) ? levelIn(part) : null;
    if (level !== null) {
      details.level = level;
    }
    const type = part.match(/^type\s+([A-Z]\d?|\d[A-Z]?)$/i);
    if (type) {
      details.typeLabel = `Type ${type[1]!.toUpperCase()}`;
    }
  }
  return details;
}

function detailCount(details: Details): number {
  return Object.keys(details).filter((key) => key !== "unsure" && key !== "unit").length;
}

/** Residences described as a heading with a short list of facts beneath it. */
function readCards(page: PageLayout, source: Source) {
  const residences: ModelResidence[] = [];
  const types = new Map<string, Details>();
  let unit: AreaUnit | null = null;
  const isHeading = (text: string) => HOME_HEADING.test(text) || /^type\s+(?:[A-Z]\d?|\d[A-Z]?)$/i.test(text);

  for (const heading of page.segments.filter((segment) => isHeading(segment.text))) {
    const lines: string[] = [];
    for (const segment of columnBelow(page.segments, heading)) {
      if (isHeading(segment.text) || segment.height > heading.height * 1.15) {
        break;
      }
      lines.push(segment.text);
    }
    const parts = lines.map(readDetailLine);
    const details = mergeDetails(parts);
    if (detailCount(details) < 2) {
      continue;
    }
    unit ??= details.unit ?? null;
    if (/^type\b/i.test(heading.text)) {
      types.set(squash(heading.text).toUpperCase(), details);
    } else {
      residences.push(buildResidence(residenceIdentity(heading.text), details, source));
    }
  }
  return { residences, types, areaUnit: unit };
}

/** A number with nothing said about it is a page number or part of a drawing, even level with a table. */
const isBareNumber = (home: ModelResidence) =>
  /^\d+$/.test(home.unitNumber) &&
  [home.building, home.level, home.typeLabel, home.bedrooms, home.bathrooms, home.interiorSqm, home.exteriorSqm, home.price, home.priceOnRequest, home.availability].every(
    (value) => value === undefined,
  );

export function readResidences(pages: PageLayout[], sourceFor: (page: number) => Source): ResidenceReading {
  const found = new Map<string, ModelResidence>();
  const types = new Map<string, { details: Details; source: Source }>();
  let areaUnit: AreaUnit | null = null;

  for (const page of pages) {
    const source = sourceFor(page.number);
    const tables = pageTables(page).map((rows) => readRows(rows, () => source));
    const cards = readCards(page, source);
    areaUnit ??= tables.map((table) => table.areaUnit).find(Boolean) ?? cards.areaUnit;
    for (const residence of [...tables.flatMap((table) => table.residences).filter((home) => !isBareNumber(home)), ...cards.residences]) {
      const key = residenceKey(residence);
      const existing = found.get(key);
      found.set(key, existing ? { ...residence, ...existing } : residence);
    }
    for (const [label, details] of cards.types) {
      types.set(label, { details, source });
    }
  }

  const residences = [...found.values()].map((residence) => {
    const type = residence.typeLabel ? types.get(residence.typeLabel.toUpperCase()) : undefined;
    if (!type) {
      return residence;
    }
    const { bedrooms, bathrooms, interiorSqm, exteriorSqm } = type.details;
    return { ...compact({ bedrooms, bathrooms, interiorSqm, exteriorSqm }), ...residence };
  });
  if (residences.length === 0) {
    for (const [label, { details, source }] of types) {
      const name = `Type ${label.slice(5)}`;
      residences.push(buildResidence({ unitNumber: name, name }, { ...details, typeLabel: name }, source));
    }
  }
  return { residences, areaUnit };
}
