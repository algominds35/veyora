import type { PropertyFacts, Source } from "../model";
import { headingOf, linesOf, paragraphsOf, type PageLayout } from "../pdf/layout";
import { COUNT_PATTERN, parseCount, squash } from "../vocabulary";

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

export function readFacts(pages: PageLayout[], sourceFor: (page: number) => Source): PropertyFacts {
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

  const cover = pages[0];
  const title = cover ? headingOf(cover) : null;
  if (cover && title && title.text.split(" ").length <= 7 && /\p{L}{2}/u.test(title.text)) {
    facts.name = {
      value: title.text,
      source: sourceFor(cover.number),
      confidence: occursElsewhere(title.text, otherText(cover.number)) ? "supported" : "uncertain",
    };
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

  facts.address = first(/^(?:address|location|site address)\s*:\s*(.{4,120})$/i, (match) => squash(match[1]!));
  if (!facts.location && facts.address) {
    facts.location = facts.address;
  }
  facts.developer = first(
    /(?:^|\b)(?:developed by|a development by|developer\s*:)\s*(.{2,80}?)\.?$/i,
    (match) => squash(match[1]!),
  );
  facts.completion = first(
    /\b(?:completion|completing|handover|ready)\b[^\d\n]{0,24}?((?:Q[1-4]|(?:early|mid|late|spring|summer|autumn|winter|january|february|march|april|may|june|july|august|september|october|november|december))?[\s,]*20\d{2})\b/i,
    (match) => squash(match[1]!),
  );
  facts.residenceCount = first(
    new RegExp(
      `\\b(${COUNT_PATTERN})\\s+(?:(?:private|luxury|exclusive|individual|exceptional|new)\\s+)*(?:residences|apartments|villas|homes|townhouses|units)\\b`,
      "i",
    ),
    (match) => {
      const count = parseCount(match[1]!);
      return count && Number.isInteger(count) ? count : null;
    },
  );
  facts.buildingCount = first(
    new RegExp(`\\b(${COUNT_PATTERN})\\s+(?:buildings|towers|blocks)\\b`, "i"),
    (match) => {
      const count = parseCount(match[1]!);
      return count && Number.isInteger(count) ? count : null;
    },
  );
  facts.email = first(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/, (match) => match[0].toLowerCase());
  // Some fonts lose the plus sign. A long number that starts with neither + nor 0 is probably one of those.
  const dialled = (pattern: RegExp) => {
    const fact = first(pattern, (match) => squash(match[1]!));
    return fact && !/^(?:\+|\(?0)/.test(fact.value) && fact.value.replace(/\D/g, "").length >= 10
      ? { ...fact, confidence: "uncertain" as const }
      : fact;
  };
  facts.whatsapp = dialled(/whats\s?app[^\d+]{0,12}(\+?[1-9][\d\s().-]{7,20}\d)/i);
  facts.phone = dialled(/(?:^|\b)(?:tel(?:ephone)?|phone|call|t)\b[^\w+]{0,3}(\+?[\d\s().-]{7,20}\d)/i);

  const prose = pages
    .slice(0, 8)
    .flatMap((page) => paragraphsOf(page.segments).map((paragraph) => ({ page: page.number, text: squash(paragraph.text) })))
    .filter((paragraph) => paragraph.text.length >= 110 && /[a-z][.!?](?:\s|$)/.test(paragraph.text))[0];
  if (prose) {
    facts.description = {
      value: shorten(prose.text, 320),
      source: sourceFor(prose.page),
      confidence: "supported",
    };
  }

  const terms = pages
    .flatMap((page) => paragraphsOf(page.segments).map((paragraph) => ({ page: page.number, text: squash(paragraph.text) })))
    .filter(({ text }) => TERMS.test(text) && text.length >= 30 && text.length <= 900)
    .toSorted((a, b) => b.text.length - a.text.length)[0];
  if (terms) {
    facts.disclaimer = { value: shorten(terms.text, 400), source: sourceFor(terms.page), confidence: "supported" };
  }

  return Object.fromEntries(Object.entries(facts).filter(([, fact]) => fact)) as PropertyFacts;
}
