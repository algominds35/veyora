import type { PageLayout } from "../pdf/layout";
import { headingOf, linesOf } from "../pdf/layout";
import { squash } from "../vocabulary";

export type NameReading = { name: string; page: number; certain: boolean; developer?: { name: string; page: number } };

/** Words that say what a file is, not which property it is about. */
const FILE_WORDS =
  /^(?:brochures?|e?brochure|floor|floors|floorplans?|plans?|amenity|amenityplans|factsheet|fact|sheet|sheets|renderings?|renders?|images?|photos?|price|prices|list|pricelist|availability|catalogue|catalog|booklet|presentation|deck|sales|marketing|digital|print|web|final|draft|copy|version|v\d+|compressed|small|low|high|res|hr|lr|hd|ref|reference|found|developer|official|new|updated|full|complete|with|w|and|en|eng|english|es|esp|fr|de|ar|ru|pdf|condos?|project|property|development|launch|sample|test|download|for|of|op|a|an|in|at|to|\d+)$/i;
const NAME_WORDS = String.raw`(?:[\p{Lu}\d][\p{L}\d'’&.-]*)(?:\s+(?:[\p{Lu}\d][\p{L}\d'’&-]*|by|de|del|la|le|at|on|of|the)){0,4}`;
const SMALL = /^(?:a|an|and|at|by|de|del|la|le|of|on|the)$/i;

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const together = (text: string) => plain(text).replaceAll(" ", "");

type Line = { page: number; text: string };

/** Capitals become an ordinary title; anything the material writes in mixed case is kept as written. */
export function asTitle(text: string): string {
  if (text !== text.toUpperCase() || !/\p{Lu}{3}/u.test(text)) {
    return text;
  }
  return text
    .split(" ")
    .map((word, index) =>
      index > 0 && SMALL.test(word) ? word.toLowerCase() : /\d/.test(word) && word.length < 4 ? word : word.charAt(0) + word.slice(1).toLowerCase(),
    )
    .join(" ");
}

/** The part of a file name that could be the property, such as "Harbour View" in "Harbour-View_brochure.pdf". */
export function namesInFilename(filename: string): string[][] {
  const base = filename.replace(/\.[a-z0-9]+$/i, "");
  // Files saved from a website are often named with an identifier.
  if (/^[0-9a-f]{8}-?[0-9a-f]{4}/i.test(base)) {
    return [];
  }
  const words = base.replace(/([\p{Ll}])(\p{Lu})/gu, "$1 $2").split(/[^\p{L}\p{N}']+/u).filter(Boolean);
  const runs: string[][] = [[]];
  for (const word of words) {
    if (/^by$/i.test(word)) {
      break;
    }
    const isIdentifier = /\d/.test(word) && word.length > 7;
    if (FILE_WORDS.test(word) || isIdentifier) {
      runs.push([]);
    } else {
      runs.at(-1)!.push(word);
    }
  }
  return runs.filter((run) => run.some((word) => word.length > 2)).sort((a, b) => b.length - a.length);
}

/** How the material itself writes a phrase, preferring one written with its spaces and in mixed case. */
function writtenAs(words: string[], lines: Line[]): { text: string; page: number } | null {
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:the\\s+)?${words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*")}(?:\\s+residences?)?(?![\\p{L}\\p{N}@./])`,
    "iu",
  );
  const found = lines.flatMap(({ text, page }) => {
    const match = text.match(pattern);
    return match ? [{ text: squash(match[0]), page }] : [];
  });
  const count = new Map<string, number>();
  found.forEach(({ text }) => count.set(plain(text), (count.get(plain(text)) ?? 0) + 1));
  const score = (text: string) =>
    (text.split(" ").length >= words.length ? 4 : 0) +
    (/^[\p{Lu}\d]/u.test(text) ? 2 : 0) +
    (text !== text.toUpperCase() ? 1 : 0) +
    Math.min(3, count.get(plain(text)) ?? 0) * 0.6;
  return found.toSorted((a, b) => score(b.text) - score(a.text))[0] ?? null;
}

function developerOf(name: string, lines: Line[], texts: Line[], filename: string): NameReading["developer"] {
  const clean = (text: string) => asTitle(squash(text.replace(/[.,;:]+$/, "")));
  const needle = plain(name).replace(/^the /, "");
  // "HARBOUR VIEW / BY / NORTHWIND" is set over several lines as often as on one.
  for (const { page, text } of texts) {
    const match = text.match(new RegExp(`${needle.split(" ").join("[^\\p{L}\\p{N}]+")}\\s+by\\s+(\\p{Lu}[\\p{L}&'’-]+(?:\\s+\\p{Lu}[\\p{L}&'’-]+){0,2})`, "iu"));
    if (match && /^\p{Lu}/u.test(match[1]!)) {
      const words = match[1]!.split(" ");
      const kept = words.filter((word, index) => index === 0 || /^\p{Lu}/u.test(word));
      return { name: clean(kept.slice(0, words.findIndex((word) => !/^\p{Lu}/u.test(word)) >>> 0).join(" ")), page };
    }
  }
  const named = filename.replace(/\.[a-z0-9]+$/i, "").split(/[^\p{L}\p{N}]+/u);
  const by = named.findIndex((word) => /^by$/i.test(word));
  const developer = by > 0 ? named[by + 1] : undefined;
  const written = developer && !FILE_WORDS.test(developer) ? writtenAs([developer], lines) : null;
  return written ? { name: clean(written.text), page: written.page } : undefined;
}

/** What the development is called. Several weak signs that agree are worth more than the largest text on the cover. */
export function readName(pages: PageLayout[], filename: string): NameReading | null {
  const lines: Line[] = pages.flatMap((page) => linesOf(page.segments).flatMap((line) => line.map(({ text }) => ({ page: page.number, text }))));
  const texts: Line[] = pages.map((page) => ({ page: page.number, text: squash(linesOf(page.segments).map((line) => line.map(({ text }) => text).join(" ")).join(" ")) }));
  const settle = (text: string, page: number, certain: boolean): NameReading => {
    const name = asTitle(squash(text));
    return { name, page, certain, developer: developerOf(name, lines, texts, filename) };
  };

  const cover = pages[0];
  const heading = cover ? headingOf(cover)?.text : undefined;
  const title = heading && heading.split(" ").length <= 7 && /\p{L}{2}/u.test(heading) ? heading : undefined;
  const repeated = (text: string) => lines.some((line) => line.page !== cover?.number && together(line.text).includes(together(text)));

  for (const words of namesInFilename(filename)) {
    if (title && together(title).includes(together(words.join(" "))) && words.length > 1) {
      return settle(title, cover!.number, true);
    }
    const written = writtenAs(words, lines);
    if (written && (words.length > 1 || lines.filter(({ text }) => together(text).includes(together(words[0]!))).length > 1)) {
      return settle(written.text, written.page, true);
    }
  }
  if (title && repeated(title)) {
    return settle(title, cover!.number, true);
  }
  const greeting = new RegExp(`\\bwelcome to\\s+(${NAME_WORDS})\\s*[.,!]?$`, "iu");
  for (const { page, text } of lines) {
    const match = text.match(greeting);
    if (match && /^[\p{Lu}\d]/u.test(match[1]!) && lines.filter((line) => together(line.text).includes(together(match[1]!))).length > 1) {
      return settle(match[1]!.replace(/\.$/, ""), page, true);
    }
  }
  if (title) {
    return settle(title, cover!.number, false);
  }
  const [words] = namesInFilename(filename);
  return words && words.length > 1 ? settle(words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" "), 1, false) : null;
}
