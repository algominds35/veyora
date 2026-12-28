import type { Availability } from "@/engine/schema";
import type { ImageCategory, RoomKind } from "./model";

export const SQFT_PER_SQM = 10.763910416709722;

export type AreaUnit = "sqm" | "sqft";

export function squash(text: string): string {
  return text.replace(/[\s\u00a0]+/g, " ").replaceAll("\u02bc", "\u2019").trim();
}

/** Accepts 1,042 / 1.042,50 / 2 450 000 / 286.5 without knowing the locale. */
export function parseNumber(text: string): number | null {
  const compact = text.replace(/[\s\u00a0'’]/g, "");
  if (!/^\d[\d.,]*$/.test(compact)) {
    return null;
  }
  const separators = [...compact.matchAll(/[.,]/g)];
  const last = separators.at(-1);
  if (!last) {
    return Number(compact);
  }
  const mixed = new Set(separators.map((match) => match[0])).size > 1;
  const digitsAfter = compact.length - last.index - 1;
  const isDecimal = mixed ? digitsAfter !== 3 || last[0] !== compact.match(/[.,]/)?.[0] : separators.length === 1 && digitsAfter !== 3;
  const whole = isDecimal ? compact.slice(0, last.index) : compact;
  const value = Number(
    whole.replace(/[.,]/g, "") + (isDecimal ? `.${compact.slice(last.index + 1)}` : ""),
  );
  return Number.isFinite(value) ? value : null;
}

const NUMBER = String.raw`\d[\d.,\u00a0' ]*\d|\d`;
const SQFT = String.raw`sq\.?\s?ft\.?|sqft|ft²|ft2|square\s(?:feet|foot)`;
const SQM = String.raw`m²|m2|sq\.?\s?m\b\.?|sqm|square\smet(?:er|re)s?`;

export function areaUnitIn(text: string): AreaUnit | null {
  if (new RegExp(SQFT, "i").test(text)) {
    return "sqft";
  }
  return new RegExp(SQM, "i").test(text) ? "sqm" : null;
}

export function toSqm(value: number, unit: AreaUnit): number {
  return unit === "sqm" ? value : Math.round((value / SQFT_PER_SQM) * 1000) / 1000;
}

export function parseArea(text: string): { sqm: number; unit: AreaUnit } | null {
  const match = text.match(new RegExp(`(${NUMBER})\\s*(${SQFT}|${SQM})`, "i"));
  const unit = match ? areaUnitIn(match[2]!) : null;
  const value = match ? parseNumber(match[1]!) : null;
  return unit && value ? { sqm: toSqm(value, unit), unit } : null;
}

const CURRENCY_CODES =
  "USD|AED|GBP|EUR|CHF|CAD|AUD|SGD|HKD|SAR|QAR|OMR|BHD|KWD|ZAR|THB|JPY|INR|TRY|MXN|BRL|NZD|SEK|NOK|DKK|PLN";

export function currencyIn(text: string): { code: string; certain: boolean } | null {
  const code = text.match(new RegExp(`\\b(${CURRENCY_CODES})\\b`, "i"));
  if (code) {
    return { code: code[1]!.toUpperCase(), certain: true };
  }
  if (/\b(?:dhs?|dirhams?)\b/i.test(text)) {
    return { code: "AED", certain: true };
  }
  if (text.includes("£")) {
    return { code: "GBP", certain: true };
  }
  if (text.includes("€")) {
    return { code: "EUR", certain: true };
  }
  // A bare dollar sign is used by several currencies.
  return text.includes("$") ? { code: "USD", certain: false } : null;
}

export function parseMoney(
  text: string,
): { amount: number; currency: string; certain: boolean } | null {
  const currency = currencyIn(text);
  if (!currency) {
    return null;
  }
  const match = text.match(new RegExp(`(${NUMBER})\\s*(m(?:illion|n)?\\b|k\\b)?`, "i"));
  const value = match ? parseNumber(match[1]!) : null;
  if (value === null) {
    return null;
  }
  const suffix = match![2]?.toLowerCase();
  const scale = suffix?.startsWith("m") ? 1_000_000 : suffix === "k" ? 1_000 : 1;
  return { amount: Math.round(value * scale), currency: currency.code, certain: currency.certain };
}

export function isPriceOnRequest(text: string): boolean {
  return /\b(?:poa|por)\b|(?:price|priced)\s+(?:up)?on\s+(?:application|request|enquiry)|price on request/i.test(text);
}

export function parseAvailability(text: string): Availability | null {
  const value = squash(text).toLowerCase();
  if (/^(?:sold(?: out)?|sale agreed)$/.test(value)) return "sold";
  if (/^(?:reserved|under offer|on hold|held)$/.test(value)) return "reserved";
  if (/^(?:coming soon|launching soon|not released|future release)$/.test(value)) return "coming_soon";
  if (/^(?:available|for sale|available now)$/.test(value)) return "available";
  return null;
}

const NUMBER_WORDS = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen",
  "nineteen", "twenty",
];

export const COUNT_PATTERN = String.raw`\d{1,4}(?:\.5)?|${NUMBER_WORDS.slice(1).join("|")}`;

export function parseCount(text: string): number | null {
  const word = NUMBER_WORDS.indexOf(text.trim().toLowerCase());
  if (word >= 0) {
    return word;
  }
  return /^\d+(?:\.\d+)?$/.test(text.trim()) ? Number(text) : null;
}

const ROOMS: Array<[RoomKind, RegExp]> = [
  ["primary_bedroom", /\b(?:primary|principal|master|main)\s+(?:bed\s?room|suite)\b/i],
  ["bathroom", /\b(?:bath\s?rooms?|shower\s?room|en[-\s]?suite|powder(?:\s?room)?|wc|cloakroom|courtesy|(?:master|guest|family)\s+bath|baths?)\b(?:\s*#?\d+)?/i],
  ["bedroom", /\b(?:bed\s?rooms?|guest\s+suite|guest\s+room)(?:\s*\d+)?\b/i],
  ["dining", /\bdining(?:\s+(?:room|area))?\b/i],
  ["kitchen", /\bkitchens?\b/i],
  ["living", /\b(?:living|sitting|family|reception|drawing)(?:\s*(?:room|area|space))\b|\bliving\b|\blounge\b|\b(?:great|florida)\s+room\b/i],
  ["terrace", /\b(?:terrace|balcony|loggia|patio|deck)\b/i],
  ["gallery", /\b(?:gallery|mezzanine|landing)\b/i],
  ["other", /\b(?:study|office|utility|laundry|dressing(?:\s+room)?|wardrobe|entrance|hall(?:way)?|foyer|store|pantry|maid'?s?\s+room|cinema room)\b/i],
];

/** "Two-bedroom" says what kind of home it is, not which room is shown. */
const HOME_SIZE = new RegExp(`\\b(?:${COUNT_PATTERN})[-\\s]*(?:double[-\\s]+)?bed\\s?rooms?\\b`, "gi");

export function roomIn(text: string): { kind: RoomKind; name: string } | null {
  const place = text.replace(HOME_SIZE, " ");
  for (const [kind, pattern] of ROOMS) {
    const match = place.match(pattern);
    if (match) {
      const name = squash(match[0]);
      return { kind, name: name.charAt(0).toUpperCase() + name.slice(1).toLowerCase() };
    }
  }
  return null;
}

/** A plan label is a room name and nothing else, so prose never becomes a hotspot. */
export function roomLabel(text: string): { kind: RoomKind; name: string } | null {
  const label = squash(text);
  if (label.length > 32 || label.split(" ").length > 4 || /[.:;,!?]/.test(label)) {
    return null;
  }
  const room = roomIn(label);
  // A unit with no number is the heading of a column, such as "Terrace m²".
  if (!room || (areaUnitIn(label) && !/\d/.test(label.replace(/[mt]2/gi, "")))) {
    return null;
  }
  const name = label === label.toUpperCase() ? label.toLowerCase() : label;
  return { kind: room.kind, name: name.charAt(0).toUpperCase() + name.slice(1) };
}

/** Headings are often set in capitals, which shout when they are used as a name. */
export function calmly(text: string): string {
  if (text !== text.toUpperCase() || !/\p{L}{3}/u.test(text)) {
    return text;
  }
  return text.replace(/[\p{L}\p{N}&.'’]+/gu, (word, at: number) => {
    if (/[&.\p{N}]/u.test(word)) {
      return word;
    }
    const lower = word.toLowerCase();
    return at > 0 && /^(?:a|an|and|at|by|for|in|of|on|the|to|with)$/.test(lower) ? lower : word.charAt(0) + lower.slice(1);
  });
}

const AMENITY =
  /\b(?:swimming pool|pool|gym(?:nasium)?|fitness|spa|sauna|hammam|library|residents'? lounge|lounge|lobby|concierge|roof(?:top)?\s?(?:garden|terrace|pool)|cinema|screening room|co-?working|wine (?:room|cellar)|padel|tennis|yoga|playground|courtyard|clubhouse|private dining|gardens?|beach club|marina|parking)\b/i;

export function mentionsAmenity(text: string): boolean {
  return AMENITY.test(text);
}

export function categoryIn(text: string): { category: ImageCategory; room?: { kind: RoomKind; name: string } } | null {
  if (/\blogo\b/i.test(text)) return { category: "logo" };
  if (/\b(?:master|site)\s?plan\b/i.test(text)) return { category: "master_plan" };
  if (/\bfloor\s?plans?\b|\bfloorplans?\b|\blayout plan\b/i.test(text)) return { category: "floor_plan" };
  if (/\b(?:aerial|drone|bird'?s[- ]eye)\b/i.test(text)) return { category: "aerial" };
  if (/\b(?:exterior|facade|façade|elevation|street view|entrance front|the building)\b/i.test(text)) return { category: "exterior" };
  if (/\b(?:roof(?:top)?\s?(?:garden|terrace|pool)|residents'?|communal|shared)\b/i.test(text)) return { category: "amenity" };
  if (/\b(?:museum|art gallery|(?:train|underground|metro|tube) station|airport)\b/i.test(text)) return { category: "surroundings" };
  const room = roomIn(text);
  if (room) return { category: "interior", room };
  if (AMENITY.test(text)) return { category: "amenity" };
  if (/\b(?:neighbou?rhood|surroundings?|local area|the area|harbour|beach|skyline)\b/i.test(text)) return { category: "surroundings" };
  return null;
}

export function levelIn(text: string): number | null {
  if (/\bground\b/i.test(text)) {
    return 0;
  }
  const ordinal = text.match(/\b(\d{1,3})(?:st|nd|rd|th)\s+(?:floor|level)\b/i);
  const labelled = text.match(/\b(?:floor|level)\s*(\d{1,3})\b/i);
  const value = ordinal?.[1] ?? labelled?.[1];
  return value ? Number(value) : null;
}

export function planLevelLabel(text: string): string | null {
  const match = text.match(
    /\b(?:lower ground|ground|first|second|third|fourth|lower|upper|entrance|roof)\s+(?:floor|level)\b/i,
  );
  if (!match) {
    return null;
  }
  const label = squash(match[0]).toLowerCase();
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** "Floors 2–25, 27–33" for a home that repeats through a building. */
export function levelsLabel(levels: number[]): string | null {
  const runs: Array<[number, number]> = [];
  for (const level of [...new Set(levels)].sort((a, b) => a - b)) {
    const run = runs.at(-1);
    if (run && level === run[1] + 1) {
      run[1] = level;
    } else {
      runs.push([level, level]);
    }
  }
  if (runs.length === 0) {
    return null;
  }
  if (levels.length === 1 && levels[0] === 0) {
    return "Ground floor";
  }
  const named = (level: number) => (level === 0 ? "ground" : String(level));
  const text = runs
    .map(([from, to]) => (from === to ? named(from) : `${named(from)}${to === from + 1 ? ", " : "–"}${named(to)}`))
    .join(", ");
  return `${levels.length > 1 ? "Floors" : "Floor"} ${text}`;
}

/** Expands "02-25 & 27-33" to every floor it covers. */
export function levelsIn(text: string): number[] {
  const levels = new Set<number>();
  for (const part of text.split(/,|&|\band\b/i)) {
    const [from, to] = [...part.matchAll(/(?<!\d)-?\d{1,3}/g)].map((match, index) =>
      Math.abs(Number(match[0])) * (index === 0 && match[0].startsWith("-") ? -1 : 1),
    );
    if (from === undefined) continue;
    for (let level = from; level <= Math.min(to ?? from, from + 200); level += 1) {
      levels.add(level);
    }
  }
  return [...levels].sort((a, b) => a - b);
}
