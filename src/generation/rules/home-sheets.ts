import type { ConfidenceLevel, ModelResidence, ResidenceRoom, Source } from "../model";
import { slugId } from "../model";
import { halvesOf, phrasesOf, type PageLayout, type Segment } from "../pdf/layout";
import { areaUnitIn, levelsIn, levelsLabel, parseArea, parseNumber, roomLabel, squash, toSqm, type AreaUnit } from "../vocabulary";
import { residenceKey, unitKey } from "./residences";

/** A home described on the page of its floor plan, and the part of that page it is described on. */
export type HomeSheet = {
  page: number;
  /** Where the sheet starts and how wide it is, as shares of the page. A spread holds two. */
  x: number;
  width: number;
  homes: ModelResidence[];
  /** Set when the sheet names a type of home and no home of its own. */
  typeOnly: boolean;
  /** The storey of the home this drawing shows, when each storey has its own page. */
  storey?: number;
  areaUnit: AreaUnit | null;
};

type Identity = { unit: string; name: string; typeLabel?: string; levels: number[]; bedrooms?: number; typeOnly?: boolean; unsure?: boolean };

const NOUN = "unit|residence|apartment|apt|villa|penthouse|townhouse|house|plot|suite|loft|duplex|phm?|penthouse mansion";
const CODE = String.raw`[A-Z]{0,3}[-.]?\d{1,4}(?:[-.]?[A-Z0-9]{1,3})?|[A-Z]{1,2}`;
const LEVELS = String.raw`(?:levels?|floors?|storeys?)\s+(-?\d{1,3}(?:\s*(?:-|–|—|to|,|&|and)\s*-?\d{1,3})*)`;
const NUMBERED = new RegExp(`\\b(${NOUN})\\.?\\s+(${CODE})(?:\\s*[|,·–-]?\\s*${LEVELS})?(?=$|\\s*[&|,·])`, "gi");
const NAMED = /^(residence|villa|penthouse|house)\s+([\p{L}][\p{L}'’-]{2,})$/iu;
const LEVEL_LINE = new RegExp(`^${LEVELS}$`, "i");
/** "Floor 1 - 1.Q", with a name for the floor sometimes in between. */
const PLACED = /^(floor|level|planta|étage|piso)\s+(-?\d{1,3})\s*[-–]\s*(?:[\p{L} ]{3,}\s*[-–]\s*)?([A-Z0-9]{1,3}[.-][A-Z0-9]{1,3}|\d{1,3}[A-Z]{1,2})$/iu;
const SIZE = String.raw`(?:(\d{1,2})\s*[- ]?\s*(?:bed\s?rooms?|beds?|br)|studio)`;
const TYPED = new RegExp(`^${SIZE}((?:\\s*\\+\\s*[\\p{L}' ]+?)?)\\s*(?:apartment|residence|villa)?\\s*[-–|,]\\s*type\\s+([A-Z0-9]{1,5})$`, "iu");
const TYPE_ONLY = /^type\s+(\d{1,4}(?:\s?[A-Z]{1,2}\d{0,2})?|[A-Z]\d{0,3})$/i;
const HOME_SIZE = new RegExp(`^${SIZE}(?:\\s*\\+[\\p{L}\\s&+']+)?(?:\\s+(?:apartment|residence|villa|penthouse|townhouse))?(?:\\s*\\|.*)?$`, "iu");
const BUILDING = /^(tower|building|block)\s+([A-Z0-9]{1,3})$/i;

/** Heads a list of rooms, which measures the same terraces again from the inside. */
const ROOM_LIST = /\b(?:usable|net|room)\s+(?:floor\s+)?(?:area|sizes?|schedule)s?$/i;
const TOTAL = /\btotal\b|\bincl\b|\bgross\b/i;
const INTERIOR = /^(?:total\s+)?(?:(?:internal|interior|indoor)(?:\s+(?:living|floor|usable))?(?:\s+area)?|(?:suite|a\/c|net|living|apartment|unit)\s+area)$/i;
const EXTERIOR = /^(?:total\s+)?(?:(?:covered|open|private|roof|external|exterior|outdoor|outside)\s+)?(?:balcon(?:y|ies)|terraces?|garden|patio|outdoor(?:\s+living)?|exterior|external)(?:\s+(?:area|space))?$/i;

const digits = (code: string) => (/^\d+$/.test(code) ? code : code.toUpperCase());
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();

function nounFor(noun: string): string {
  return { unit: "Residence", apt: "Apartment", ph: "Penthouse", phm: "Penthouse Mansion" }[noun.toLowerCase()] ?? capital(noun);
}

function sizeOf(count: string | undefined): number {
  return count === undefined ? 0 : Number(count);
}

/** Every home named in one line. "Unit 07 | Level 2-25 & Unit 06 | Level 27-33" names two. */
function identitiesIn(text: string): Identity[] {
  const placed = text.match(PLACED);
  if (placed) {
    const unit = placed[3]!.toUpperCase();
    return [{ unit, name: `Residence ${unit}`, levels: [Number(placed[2])] }];
  }
  const typed = text.match(TYPED);
  if (typed) {
    const bedrooms = sizeOf(typed[1]);
    const extra = squash(typed[2] ?? "").replace(/^\+\s*/, "").toLowerCase();
    const size = [bedrooms === 0 ? "Studio" : `${bedrooms} bedroom`, extra && `+ ${extra}`].filter(Boolean).join(" ");
    const type = `Type ${typed[3]!.toUpperCase()}`;
    return [{ unit: `${size} ${type}`, name: `${size}, ${type}`, typeLabel: type, bedrooms, levels: [] }];
  }
  const typeOnly = text.match(TYPE_ONLY);
  if (typeOnly) {
    const type = typeOnly[1]!.toUpperCase().replace(/\s/g, "");
    return [{ unit: `Type ${type}`, name: `Type ${type}`, typeLabel: type, levels: [], typeOnly: true }];
  }
  const named = text.match(NAMED);
  if (named && !/^(?:type|plan|name|features?|level|floor|size)$/i.test(named[2]!)) {
    const name = `${capital(named[1]!)} ${capital(named[2]!)}`;
    return [{ unit: capital(named[2]!), name, typeLabel: name, levels: [] }];
  }
  const matches = [...text.matchAll(NUMBERED)];
  // Anything before the first name or after the last makes it a sentence that mentions a home.
  if (matches.length === 0 || matches[0]!.index > 0 || matches.reduce((sum, [part]) => sum + part.length, 0) < text.length * 0.7) {
    return [];
  }
  return matches.map(([, noun, code, levels]) => ({
    unit: /^phm?$/i.test(noun!) ? `${noun!.toUpperCase()} ${digits(code!)}` : digits(code!),
    name: `${nounFor(noun!)} ${digits(code!)}`,
    levels: levels ? levelsIn(levels) : [],
  }));
}

const alike = (a: Segment, b: Segment) => Math.abs(a.height - b.height) <= Math.max(a.height, b.height) * 0.12;

/** The homes a page is about, or none when it lists homes side by side, as a key plan does. */
function subjectOf(phrases: Segment[]): { line: Segment; homes: Identity[] } | null {
  const candidates = phrases
    .map((line) => ({ line, homes: identitiesIn(line.text) }))
    .filter(({ homes }) => homes.length > 0);
  // A home with a number says more than its type, and larger text says what the page is about.
  const rank = ({ line, homes }: (typeof candidates)[number]) => line.height * (homes[0]!.typeOnly ? 0.5 : 1);
  const best = candidates.toSorted((a, b) => rank(b) - rank(a))[0];
  if (!best) {
    return null;
  }
  const rivals = candidates.filter(
    ({ line, homes }) => alike(line, best.line) && unitKey(homes[0]!.unit) !== unitKey(best.homes[0]!.unit),
  );
  return rivals.length > 0 || phrases.some(({ text }) => /\bkey\s?plan\b/i.test(text) && text.length < 48) ? null : best;
}

/** Floors the page gives for the home, told apart from the storeys inside it. */
function readLevels(phrases: Segment[], subject: Identity): { levels: number[]; storey?: number } {
  const lines = phrases.flatMap((phrase) => {
    // A long list of floors is often set on the line below the word.
    const below = /^(?:levels?|floors?)$/i.test(phrase.text)
      ? phrases.find((other) => other.y > phrase.y && other.y - phrase.y < phrase.height * 2 && Math.abs(other.x + other.width / 2 - phrase.x - phrase.width / 2) < other.width)
      : undefined;
    const match = [phrase.text, below?.text].filter(Boolean).join(" ").match(LEVEL_LINE);
    return match ? [levelsIn(match[1]!)] : [];
  });
  const range = lines.find((levels) => levels.length > 1 && levels.length <= 4 && levels[0]! > 6);
  const storeys = range ? lines.filter((levels) => levels.length === 1 && levels[0]! >= 1 && levels[0]! <= range.length) : [];
  if (range && storeys.length > 0) {
    return { levels: range, storey: storeys.length === 1 ? storeys[0]![0] : undefined };
  }
  return { levels: subject.levels.length > 0 ? subject.levels : [...new Set(lines.flat())].sort((a, b) => a - b) };
}

/** "Terrazas cubiertas / Covered Terraces" says the same thing twice, so either half may be understood. */
const wordings = (text: string) => [text, ...text.split(/\s*\/\s*/)].map(squash);

type AreaLabel = { segment: Segment; kind: "interior" | "exterior" };

function readAreas(segments: Segment[]): { interiorSqm?: number; exteriorSqm?: number; unit: AreaUnit | null } {
  const labels: AreaLabel[] = segments.flatMap((segment): AreaLabel[] => {
    const options = wordings(segment.text);
    if (options.some((text) => INTERIOR.test(text))) return [{ segment, kind: "interior" }];
    if (options.some((text) => EXTERIOR.test(text) && !TOTAL.test(text))) return [{ segment, kind: "exterior" }];
    return [];
  });
  const middle = (segment: Segment) => segment.y + segment.height / 2;
  const centre = (segment: Segment) => segment.x + segment.width / 2;
  const valueOf = (candidate: Segment) => {
    const own = parseArea(candidate.text);
    if (own) return own;
    const bare = /^[\d.,]+$/.test(candidate.text) ? parseNumber(candidate.text) : null;
    const header = segments
      .filter((other) => other.y < candidate.y && other.text.length <= 12 && areaUnitIn(other.text) && !/\d{2}/.test(other.text) && Math.abs(other.x + other.width - candidate.x - candidate.width) < 12)
      .toSorted((a, b) => b.y - a.y)[0];
    const unit = header && areaUnitIn(header.text);
    return bare !== null && unit ? { sqm: toSqm(bare, unit), unit } : null;
  };
  const beside = ({ segment }: AreaLabel) =>
    segments
      .filter((other) => other.x >= segment.x + segment.width - 1 && Math.abs(middle(other) - middle(segment)) < segment.height * 0.6)
      .toSorted((a, b) => a.x - b.x)
      .slice(0, 2)
      .map(valueOf)
      .find((value) => value !== null);
  const beneath = ({ segment }: AreaLabel) =>
    segments
      .filter((other) => {
        const gap = other.y - segment.y - segment.height;
        return gap > -1 && gap < segment.height * 3 && Math.abs(centre(other) - centre(segment)) < Math.max(other.width, segment.width) * 0.6;
      })
      .toSorted((a, b) => a.y - b.y)
      .slice(0, 1)
      .map(valueOf)
      .find((value) => value !== null);

  for (const read of [beside, beneath]) {
    const found = labels.flatMap((label) => {
      const value = read(label);
      return value ? [{ ...label, value }] : [];
    });
    const interior = found.find(({ kind }) => kind === "interior");
    if (!interior) continue;
    // Terraces drawn on the plan carry measurements too; only the ones in the same table count.
    const inTable = found.filter(({ segment }) =>
      read === beside
        ? Math.abs(segment.x - interior.segment.x) < 6 || Math.abs(centre(segment) - centre(interior.segment)) < 6
        : Math.abs(segment.y - interior.segment.y) < 4,
    );
    const roomList = segments.find((segment) => segment.y > interior.segment.y && Math.abs(segment.x - interior.segment.x) < 6 && wordings(segment.text).some((text) => ROOM_LIST.test(text)));
    const seen = new Set<string>();
    const outside = inTable.filter(({ segment, kind }) => {
      if (roomList && segment.y > roomList.y) return false;
      const key = segment.text.toLowerCase();
      return kind === "exterior" && !seen.has(key) && Boolean(seen.add(key));
    });
    const exteriorSqm = outside.reduce((sum, { value }) => sum + value.sqm, 0);
    return {
      interiorSqm: interior.value.sqm,
      exteriorSqm: exteriorSqm > 0 ? Math.round(exteriorSqm * 1000) / 1000 : undefined,
      unit: interior.value.unit,
    };
  }
  return { unit: null };
}

/** `written` is each wording of the name on the page, which may use two languages. */
export type ListedRoom = ResidenceRoom & { written: string[] };

/** A list of rooms with their sizes, for homes whose drawing carries no names. */
export function readRoomList(segments: Segment[]): ListedRoom[] {
  const heading = segments.find(({ text }) => wordings(text).some((part) => ROOM_LIST.test(part)));
  if (!heading) {
    return [];
  }
  return segments
    .filter((segment) => Math.abs(segment.x - heading.x) < 6 && segment.y > heading.y)
    .toSorted((a, b) => a.y - b.y)
    .flatMap((segment): ListedRoom[] => {
      const written = segment.text.split(/\s\/\s/).map(squash);
      const room = written
        .toReversed()
        .map((part) => ({ part, room: roomLabel(part.replace(/-/g, " ")) }))
        .find((entry) => entry.room)?.room;
      const size = segments.find(
        (other) => other.x > segment.x + segment.width && Math.abs(other.y - segment.y) < segment.height * 0.6 && /^[\d.,]+$/.test(other.text),
      );
      const areaSqm = size ? (parseNumber(size.text) ?? undefined) : undefined;
      return room && areaSqm ? [{ ...room, areaSqm, written }] : [];
    });
}

/** A room with only a toilet counts as half a bathroom, as it does in a list of features. */
function bathroomsIn(rooms: ResidenceRoom[]): number | undefined {
  const baths = rooms.filter((room) => room.kind === "bathroom");
  return baths.reduce((sum, { name }) => sum + (/\b(?:courtesy|powder|wc|cloakroom)\b/i.test(name) ? 0.5 : 1), 0) || undefined;
}

const isBedroom = (kind: string) => kind === "bedroom" || kind === "primary_bedroom";

function readSheet(page: PageLayout, sourceFor: (page: number) => Source): Omit<HomeSheet, "x" | "width"> | null {
  const phrases = phrasesOf(page.segments);
  const subject = subjectOf(phrases);
  if (!subject) {
    return null;
  }
  const [first] = subject.homes as [Identity, ...Identity[]];
  const areas = readAreas(page.segments);
  const rooms = readRoomList(page.segments);
  const { levels, storey } = readLevels(phrases, first);
  const size = phrases.map(({ text }) => text.match(HOME_SIZE)).find(Boolean);
  const baths = phrases
    .map(({ text }) => text.match(/(?:^|\|\s*)(\d{1,2}(?:\.5)?)(\s+1\/2|\s*½)?\s*bath(?:room)?s?\b(?!\s*#?\d)/i))
    .find(Boolean);
  const listed = (matches: (kind: string) => boolean) => rooms.filter((room) => matches(room.kind)).length || undefined;
  // Without a stated number, the bedrooms drawn on the plan are the evidence.
  const labels = page.segments.filter(({ text }) => roomLabel(text) && !HOME_SIZE.test(text));
  const usual = labels.map(({ height }) => height).sort((a, b) => a - b)[Math.floor(labels.length / 2)] ?? 0;
  const drawn = labels.filter(({ text, height }) => isBedroom(roomLabel(text)!.kind) && height < usual * 1.5).length || undefined;
  const stated = first.bedrooms ?? (size ? sizeOf(size[1]) : undefined) ?? listed(isBedroom);
  const bedrooms = stated ?? drawn;
  if (areas.interiorSqm === undefined && (stated === undefined || labels.length < 3)) {
    return null;
  }

  const building = phrases.map(({ text }) => text.match(BUILDING)).find(Boolean);
  // The same page may state the floor twice, in two languages, and disagree with itself.
  const placed = phrases.flatMap(({ text }) => identitiesIn(text)).filter(({ unit }) => unitKey(unit) === unitKey(first.unit));
  const otherLevel = placed.find((entry) => entry.levels.length === 1 && levels.length === 1 && entry.levels[0] !== levels[0]);
  const agreed = otherLevel && first.unit.startsWith(String(otherLevel.levels[0])) ? otherLevel.levels : levels;
  const confidence: ConfidenceLevel = stated === undefined || otherLevel ? "uncertain" : "supported";
  const { typeLabel } = first;

  return {
    page: page.number,
    typeOnly: Boolean(first.typeOnly),
    storey,
    areaUnit: areas.unit,
    homes: subject.homes.map((home, index) => {
      const at = index === 0 ? agreed : home.levels;
      const residence: ModelResidence = {
        id: slugId("residence", home.name),
        unitNumber: home.unit,
        name: home.name,
        typeLabel: typeLabel && home.typeOnly ? `Type ${typeLabel}` : typeLabel,
        building: building ? `${capital(building[1]!)} ${building[2]!.toUpperCase()}` : undefined,
        level: at[0],
        levels: at.length > 1 ? at : undefined,
        bedrooms,
        bathrooms: baths ? Number(baths[1]) + (baths[2] ? 0.5 : 0) : bathroomsIn(rooms),
        interiorSqm: areas.interiorSqm,
        exteriorSqm: areas.exteriorSqm,
        rooms: rooms.length > 0 ? rooms.map(({ name, kind, areaSqm }) => ({ name, kind, areaSqm })) : undefined,
        source: sourceFor(page.number),
        confidence,
      };
      return Object.fromEntries(Object.entries(residence).filter(([, value]) => value !== undefined)) as ModelResidence;
    }),
  };
}

/** Reads each page that describes one home beside its plan. */
export function readHomeSheets(pages: PageLayout[], sourceFor: (page: number) => Source): HomeSheet[] {
  const sheets = pages.flatMap((page): HomeSheet[] => {
    if (page.width > page.height * 1.2) {
      const halves = halvesOf(page).map(({ page: half, x }) => ({ sheet: readSheet(half, sourceFor), x }));
      const [left, right] = halves.map(({ sheet }) => sheet?.homes[0]?.name);
      if (left && right && left !== right) {
        return halves.map(({ sheet, x }) => ({ ...sheet!, x: x / page.width, width: 0.5 }));
      }
    }
    const sheet = readSheet(page, sourceFor);
    return sheet ? [{ ...sheet, x: 0, width: 1 }] : [];
  });
  // A page between two pages about the same building is about that building too.
  const buildingOf = (sheet: HomeSheet | undefined) => sheet?.homes[0]?.building;
  sheets.forEach((sheet, index) => {
    const before = buildingOf(sheets[index - 1]);
    if (!buildingOf(sheet) && before && before === buildingOf(sheets[index + 1])) {
      sheet.homes = sheet.homes.map((home) => ({ ...home, building: before }));
    }
  });
  return sheets;
}

const sameLevels = (a: ModelResidence, b: ModelResidence) =>
  (a.levels ?? [a.level]).join() === (b.levels ?? [b.level]).join();

/**
 * Joins the homes found on plan pages with the ones a price list already gave, and says which homes
 * each page is about. The same number on other floors is another home.
 */
export function mergeHomeSheets(
  given: ModelResidence[],
  sheets: HomeSheet[],
): { residences: ModelResidence[]; homesOn: Map<HomeSheet, string[]> } {
  // A key plan names every home and says little about them, so their own pages replace it.
  const detailed = new Set(sheets.flatMap(({ homes }) => homes.map((home) => unitKey(home.unitNumber))));
  const residences = given.filter(
    (home) => !detailed.has(unitKey(home.unitNumber)) || [home.level, home.interiorSqm, home.price, home.availability].some((value) => value !== undefined),
  );
  const listed = [...residences];
  const homesOn = new Map<HomeSheet, string[]>();
  const type = (label: string | undefined) => (label ?? "").toUpperCase().replace(/^TYPE\s+|[^A-Z0-9]/g, "");
  const fill = (index: number, sheet: ModelResidence) => {
    const known = residences[index]!;
    residences[index] = {
      ...sheet,
      ...known,
      typeLabel: known.typeLabel === undefined || type(known.typeLabel) === type(sheet.typeLabel) ? (sheet.typeLabel ?? known.typeLabel) : known.typeLabel,
      confidence: known.confidence === "uncertain" ? known.confidence : "supported",
    };
  };
  const found: Array<{ home: ModelResidence; sheets: HomeSheet[] }> = [];

  for (const sheet of sheets) {
    homesOn.set(sheet, []);
    for (const home of sheet.homes) {
      const ofType = sheet.typeOnly
        ? listed.flatMap((entry, index) => (type(entry.typeLabel) === type(home.typeLabel) ? [index] : []))
        : listed.flatMap((entry, index) => (residenceKey(entry) === residenceKey(home) || unitKey(entry.unitNumber) === unitKey(home.unitNumber) ? [index] : []));
      if (ofType.length > 0) {
        ofType.forEach((index) => {
          const { name: _name, unitNumber: _unit, id: _id, level: _level, levels: _levels, ...details } = home;
          void [_name, _unit, _id, _level, _levels];
          fill(index, details as ModelResidence);
        });
        homesOn.get(sheet)!.push(...ofType.map((index) => residences[index]!.id));
        continue;
      }
      const again = found.find((entry) => residenceKey(entry.home) === residenceKey(home) && sameLevels(entry.home, home));
      if (again) {
        // An overview page may come first and say less than the pages after it.
        again.home = { ...home, ...again.home, interiorSqm: Math.max(home.interiorSqm ?? 0, again.home.interiorSqm ?? 0) || undefined };
        again.sheets.push(sheet);
      } else {
        found.push({ home, sheets: [sheet] });
      }
    }
  }

  for (const { home, sheets: on } of found) {
    const namesakes = found.filter((entry) => residenceKey(entry.home) === residenceKey(home));
    const floors = levelsLabel(home.levels ?? (home.level === undefined ? [] : [home.level]));
    const apart =
      namesakes.length > 1 && floors
        ? { name: `${home.name}, ${floors.toLowerCase()}`, unitNumber: `${home.unitNumber}, ${floors.toLowerCase()}`, typeLabel: home.typeLabel ?? home.name }
        : {};
    const settled = { ...home, ...apart };
    settled.id = slugId("residence", [settled.building, settled.name].filter(Boolean).join(" "));
    residences.push(settled);
    on.forEach((sheet) => homesOn.get(sheet)!.push(settled.id));
  }
  return { residences, homesOn };
}
