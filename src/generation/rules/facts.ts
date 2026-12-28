import type { PropertyFacts, Source } from "../model";
import { headingOf, linesOf, paragraphsOf, phrasesOf, type PageLayout } from "../pdf/layout";
import { COUNT_PATTERN, parseCount, squash } from "../vocabulary";
import { readName } from "./name";

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function occursElsewhere(phrase: string, texts: string[]): boolean {
  const needle = normalize(phrase);
  return texts.some((text) => {
    const haystack = normalize(text);
    return haystack.includes(needle) || haystack.replaceAll(" ", "").includes(needle.replaceAll(" ", ""));
  });
}

function shorten(text: string, limit: number): string {
  if (text.length <= limit) {
    return text;
  }
  const sentences = text.match(/[^.!?]+[.!?]+/g) ?? [];
  let result = "";
  for (const sentence of sentences) {
    if (result && result.length + sentence.length > limit) {
      break;
    }
    result += sentence;
  }
  return squash(result) || text;
}

/** The small print of a brochure, which buyers of the showroom should see too. */
const TERMS =
  /\b(?:fictional|for illustration|illustrative|indicative|computer[-\s]generated|artist[’']?s? impressions?|subject to change|do(?:es)? not (?:constitute|form part))\b/i;

/** Cities people buy new homes in, so that "located in Harbour Point" can say which city that is. */
const CITIES =
  /\b(?:Abu Dhabi|Amsterdam|Athens|Auckland|Austin|Bangkok|Barcelona|Berlin|Boston|Brisbane|Cannes|Cape Town|Chicago|Doha|Dubai|Dublin|Edinburgh|Estepona|Fort Lauderdale|Geneva|Hong Kong|Ibiza|Istanbul|Jeddah|Lisbon|London|Los Angeles|Madrid|Málaga|Manchester|Marbella|Melbourne|Miami|Milan|Monaco|Mumbai|Munich|New York|Nice|Palma|Paris|Porto|Ras Al Khaimah|Riyadh|Rome|San Francisco|Seattle|Sharjah|Singapore|Sydney|Tel Aviv|Tokyo|Toronto|Valencia|Vancouver|Vienna|Zurich)\b/g;
const WORD = String.raw`\p{Lu}\p{Ll}[\p{L}'’-]*`;
const PLACE = String.raw`${WORD}(?:\s+(?:${WORD}|of|de|del|la|al))*(?:,\s+${WORD}(?:\s+${WORD})*)?`;

/** "Located in the vibrant Harbour Point" and the city the brochure talks about most. */
function placeIn(lines: Array<{ page: number; text: string }>, printed: string[]): { value: string; page: number } | null {
  const cities = new Map<string, number>();
  for (const { text } of lines) {
    for (const [city] of text.matchAll(CITIES)) cities.set(city, (cities.get(city) ?? 0) + 1);
  }
  const city = [...cities].sort((a, b) => b[1] - a[1])[0]?.[0];
  const pattern = new RegExp(`\\b(?:[Ll]ocated|[Ss]ituated|[Nn]estled|[Ss]et|[Aa]ddress)\\s+(?:in|on|at|within)\\s+(?:the\\s+)?(?:\\p{Ll}+\\s+){0,3}(${PLACE})`, "u");
  // Items of a list run together, so the first word of the next one can look like a place.
  const isInText = (place: string) => printed.some((line) => line.lastIndexOf(place.split(" ")[0]!) > 0);
  for (const { page, text } of lines) {
    const place = text.match(pattern)?.[1]?.replace(/\s+(?:of|de|del|la|al)$/, "");
    if (place && place.length > 3 && isInText(place)) {
      return { value: city && !place.includes(city) ? `${place}, ${city}` : place, page };
    }
  }
  return city ? { value: city, page: lines.find(({ text }) => text.includes(city))!.page } : null;
}

/** What the homes themselves show, which settles which of several numbers is about this development. */
export type Observed = { residences: number; buildings: number };

export function readFacts(
  pages: PageLayout[],
  sourceFor: (page: number) => Source,
  filename = "",
  observed: Observed = { residences: 0, buildings: 0 },
): PropertyFacts {
  const facts: PropertyFacts = {};
  const lines = pages.flatMap((page) =>
    linesOf(page.segments).flatMap((line) => line.map((segment) => ({ page: page.number, text: segment.text }))),
  );
  const otherText = (page: number) => lines.filter((line) => line.page !== page).map((line) => line.text);

  const first = <T>(pattern: RegExp, read: (match: RegExpMatchArray) => T | null) => {
    for (const line of lines) {
      const match = line.text.match(pattern);
      const value = match ? read(match) : null;
      if (value !== null && value !== undefined) {
        return { value, source: sourceFor(line.page), confidence: "supported" as const };
      }
    }
    return undefined;
  };

  const paragraphs = pages.flatMap((page) => paragraphsOf(phrasesOf(page.segments)).map(({ text }) => ({ page: page.number, text: squash(text) })));
  // A sentence runs over several lines, so "120" can end one and "homes" start the next.
  const running = [...lines, ...paragraphs.filter(({ text }) => text.length > 40)];

  /** Brochures also count the homes and towers of the wider district, so all the numbers are compared. */
  const count = (pattern: RegExp, seen: number): PropertyFacts["residenceCount"] => {
    const found = running.flatMap(({ page, text }) =>
      [...text.matchAll(pattern)].flatMap((match) => {
        const value = parseCount(match[1]!);
        const isYear = value !== null && value >= 1900 && value < 2100;
        return value && Number.isInteger(value) && !isYear ? [{ value, page }] : [];
      }),
    );
    const best = found.find(({ value }) => value === seen) ?? found[0];
    return best && {
      value: best.value,
      source: sourceFor(best.page),
      confidence: best.value === seen || new Set(found.map(({ value }) => value)).size === 1 ? "supported" : "uncertain",
    };
  };

  const cover = pages[0];
  const title = cover ? headingOf(cover) : null;
  const naming = readName(pages, filename);
  if (naming) {
    facts.name = { value: naming.name, source: sourceFor(naming.page), confidence: naming.certain ? "supported" : "uncertain" };
  }
  if (cover && title) {
    const subtitle = cover.segments.find(
      (segment) =>
        segment !== title &&
        segment.height < title.height &&
        /^[\p{L}][\p{L}\s.'’-]+(?:,\s*[\p{L}][\p{L}\s.'’-]+)+$/u.test(segment.text) &&
        segment.text.length <= 80,
    );
    if (subtitle) {
      const known = subtitle.text
        .split(",")
        .some((part) => occursElsewhere(part, otherText(cover.number)));
      facts.location = {
        value: subtitle.text,
        source: sourceFor(cover.number),
        confidence: known ? "supported" : "uncertain",
      };
    }
  }

  facts.address = first(/^(?:address|location|site (?:address|location)|property address)\s*:\s*(.{4,120})$/i, (match) => squash(match[1]!));
  if (!facts.location && facts.address) {
    facts.location = facts.address;
  }
  if (!facts.location) {
    const place = placeIn(running, lines.map(({ text }) => text));
    facts.location = place ? { value: place.value, source: sourceFor(place.page), confidence: "uncertain" } : undefined;
  }
  facts.developer = first(
    /(?:^|\b)(?:developed by|a development by|developer\s*:)\s*(.{2,80}?)\.?$/i,
    (match) => squash(match[1]!.replace(/\s*[(“].*$/, "")),
  );
  if (!facts.developer && naming?.developer) {
    facts.developer = { value: naming.developer.name, source: sourceFor(naming.developer.page), confidence: "supported" };
  }
  facts.completion = first(
    /\b(?:completion|completing|handover|ready)\b[^\d\n]{0,24}?((?:Q[1-4]|(?:early|mid|late|spring|summer|autumn|winter|january|february|march|april|may|june|july|august|september|october|november|december))?[\s,]*20\d{2})\b/i,
    (match) => squash(match[1]!),
  );
  const DESCRIBED = String.raw`(?:(?!(?:storeys?|stories|floors?|to|and|or|of|bed(?:room)?s?|minutes?)\b)[\p{L}-]+\s+){0,3}`;
  facts.residenceCount = count(
    new RegExp(`(?<![\\d.,-])(${COUNT_PATTERN})\\s+${DESCRIBED}(?:residences|apartments|villas|homes|townhouses|units)\\b`, "giu"),
    observed.residences,
  );
  facts.buildingCount = count(new RegExp(`(?<![\\d.,-])(${COUNT_PATTERN})\\s+${DESCRIBED}(?:buildings|towers|blocks)\\b`, "giu"), observed.buildings);
  const address = (match: RegExpMatchArray) => match[0].toLowerCase();
  facts.email =
    first(/[\w.+-]*(?:sales|info|enquir|inquir|contact|hello)[\w.+-]*@[\w-]+(?:\.[\w-]+)+/i, address) ??
    first(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/, address);
  // Some fonts lose the plus sign. A long number that starts with neither + nor 0 is probably one of those.
  const dialled = (pattern: RegExp) => {
    const fact = first(pattern, (match) => squash(match[1]!));
    return fact && !/^(?:\+|\(?0)/.test(fact.value) && fact.value.replace(/\D/g, "").length >= 10
      ? { ...fact, confidence: "uncertain" as const }
      : fact;
  };
  facts.whatsapp = dialled(/whats\s?app[^\d+]{0,12}(\+?[1-9][\d\s().-]{7,20}\d)/i);
  facts.phone = dialled(/(?:^|\b)(?:tel(?:ephone)?|phone|call|t)\b[^\w+]{0,3}(\+?[\d\s().-]{7,20}\d)/i)
    ?? dialled(/\btel(?:ephone)?\b.{0,16}\((\d{3}[\s.-]\d{3}[\s.-]\d{4})\)/i)
    ?? dialled(/(?<![\d+])(\+[1-9][\d\s().-]{8,18}\d)(?!\d)/);

  const named = naming ? normalize(naming.name).replace(/^the /, "") : null;
  const listing = new Set(pages.filter((page) => /^(?:table of )?contents$/i.test(headingOf(page)?.text ?? "")).map((page) => page.number));
  const describing = paragraphs.filter(
    ({ page, text }) =>
      page <= 14 && !listing.has(page) && text.length >= 110 && /[a-z][.!?](?:\s|$)/.test(text) && /^[\p{Lu}\d“"‘]/u.test(text) && !TERMS.test(text) && !/[$£€]\s?\d/.test(text),
  );
  // Brochures in two languages say everything twice, and the showroom around it is in English.
  const inEnglish = describing.filter(({ text }) => (text.match(/\b(?:the|and|of|with)\b/gi) ?? []).length >= 3);
  const prose = [inEnglish, describing]
    .map((texts) => texts.find(({ text }) => named && normalize(text).includes(named)) ?? texts.find(({ page }) => page <= 8))
    .find(Boolean);
  if (prose) {
    facts.description = {
      value: shorten(prose.text, 320),
      source: sourceFor(prose.page),
      confidence: "supported",
    };
  }

  const terms = paragraphs
    .filter(({ text }) => TERMS.test(text) && text.length >= 30 && text.length <= 900)
    .toSorted((a, b) => b.text.length - a.text.length)[0];
  if (terms) {
    facts.disclaimer = { value: shorten(terms.text.replace(/^[\p{Lu}\s]{4,40}(?=1\.\s)/u, ""), 400), source: sourceFor(terms.page), confidence: "supported" };
  }

  return Object.fromEntries(Object.entries(facts).filter(([, fact]) => fact)) as PropertyFacts;
}
