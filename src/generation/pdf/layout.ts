import { squash } from "../vocabulary";

/** A run of text in page points, measured from the top-left corner. */
export type Segment = {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type Box = { x: number; y: number; width: number; height: number };

export type PagePicture = { id: string; box: Box };

export type PageLayout = {
  number: number;
  width: number;
  height: number;
  segments: Segment[];
  images: PagePicture[];
};

/**
 * Titles are often set as "U P P E R". The letters belong together, and a digit after them starts a
 * new word because the space between words is lost in this setting.
 */
export function closeLetterSpacing(text: string): string {
  const parts = text.trim().split(/\s+/);
  const single = parts.filter((part) => part.length === 1).length;
  const letters = parts.filter((part) => /^\p{Lu}{1,2}$/u.test(part)).length;
  if (parts.length < 2 || letters < 2 || single < parts.length * 0.75) {
    return text;
  }
  return parts.join("").replace(/(\p{L})(\d)/gu, "$1 $2");
}

const lettersOf = (text: string) => text.toLowerCase().replace(/[^\p{L}]/gu, "");
/** A character the font draws but does not name comes out as a control or private-use character. */
export const isBroken = (text: string) => /[\p{Cc}\p{Co}\p{Cn}\uFFFD]/u.test(text);

/**
 * Some fonts do not say which character a digit is, so "UNIT 01" arrives without its number. When the
 * file also holds the same words in readable form, even hidden under the page, those are used instead.
 */
export function repairText(segments: Segment[], all: Segment[]): Segment[] {
  const readable = all.filter((other) => !isBroken(other.text) && /\d/.test(other.text));
  const sameWords = (letters: string) =>
    letters.length > 2 ? readable.find((other) => lettersOf(other.text) === letters)?.text : undefined;
  /** The start of a line that runs off the page is lost, so only its end can be compared. */
  const sameEnding = (text: string) => {
    const [first = "", ...rest] = text.split(/[^\p{L}]+/u).filter(Boolean);
    const ending = readable.find(
      (other) => /^\d/.test(other.text) && rest.length > 0 && lettersOf(other.text) === lettersOf(rest.join("")),
    );
    return ending && `${first} ${ending.text}`;
  };
  const clean = (text: string) => squash(text.replace(/[\p{Cc}\p{Co}\p{Cn}\uFFFD]/gu, " "));

  const broken = segments.filter((segment) => isBroken(segment.text));
  const repaired = linesOf(broken).flatMap((line) => {
    const text = line.map((segment) => segment.text).join(" ");
    const whole = sameWords(lettersOf(text)) ?? sameEnding(text);
    const [first] = line;
    return whole && first
      ? [{ ...first, text: whole, width: Math.max(...line.map((segment) => segment.x + segment.width)) - first.x }]
      : line.map((segment) => ({ ...segment, text: sameWords(lettersOf(segment.text)) ?? clean(segment.text) }));
  });
  return [...segments.filter((segment) => !broken.includes(segment)), ...repaired.filter((segment) => segment.text)];
}

/** Shadows and outlines are made by printing the same text twice in almost the same place. */
function withoutEchoes(runs: Segment[]): Segment[] {
  const kept = new Map<string, Segment[]>();
  return runs.filter((run) => {
    const same = kept.get(run.text) ?? [];
    if (same.some((other) => Math.abs(other.x - run.x) < run.height * 0.9 && Math.abs(other.y - run.y) < run.height * 0.9)) {
      return false;
    }
    kept.set(run.text, [...same, run]);
    return true;
  });
}

/** Joins glyph runs into phrases, splitting where a gap suggests another column. */
export function joinRuns(runs: Segment[]): Segment[] {
  const ordered = withoutEchoes(runs.filter((run) => run.text.trim().length > 0))
    .map((run) => ({ ...run, text: closeLetterSpacing(run.text) }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: Segment[][] = [];
  for (const run of ordered) {
    const row = rows.findLast(
      (candidate) =>
        Math.abs(candidate[0]!.y + candidate[0]!.height - (run.y + run.height)) <
        Math.min(candidate[0]!.height, run.height) * 0.35,
    );
    if (row) {
      row.push(run);
    } else {
      rows.push([run]);
    }
  }

  return rows.flatMap((row) => {
    const joined: Segment[] = [];
    for (const run of row.sort((a, b) => a.x - b.x)) {
      const previous = joined.at(-1);
      const gap = previous ? run.x - (previous.x + previous.width) : Infinity;
      // Runs printed over each other are different pieces of text.
      if (previous && gap < Math.max(previous.height, run.height) * 0.7 && gap > -run.height) {
        const space = gap > run.height * 0.12 && !previous.text.endsWith(" ") ? " " : "";
        previous.text = `${previous.text}${space}${run.text}`;
        previous.width = run.x + run.width - previous.x;
        previous.height = Math.max(previous.height, run.height);
      } else {
        joined.push({ ...run });
      }
    }
    return joined.map((segment) => ({ ...segment, text: squash(segment.text) }));
  });
}

export function overlapX(a: Box, b: Box): number {
  return Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
}

export function linesOf(segments: Segment[]): Segment[][] {
  const lines: Segment[][] = [];
  for (const segment of [...segments].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const middle = segment.y + segment.height / 2;
    const line = lines.find((candidate) => {
      const first = candidate[0]!;
      return middle > first.y && middle < first.y + first.height;
    });
    if (line) {
      line.push(segment);
    } else {
      lines.push([segment]);
    }
  }
  return lines.map((line) => line.sort((a, b) => a.x - b.x));
}

/** Consecutive lines in one column, in reading order, starting below `start`. */
export function columnBelow(segments: Segment[], start: Segment, maxGap = 2.4): Segment[] {
  const column: Segment[] = [];
  let previous = start;
  const below = segments
    .filter((segment) => segment.y > start.y && overlapX(segment, start) > 0)
    .sort((a, b) => a.y - b.y);
  for (const segment of below) {
    const gap = segment.y - (previous.y + previous.height);
    if (gap > maxGap * segment.height) {
      break;
    }
    column.push(segment);
    previous = segment;
  }
  return column;
}

/** Text blocks with the same left edge or the same middle, and even line spacing. */
export function paragraphsOf(segments: Segment[]): Segment[] {
  const paragraphs: Segment[] = [];
  const middle = (segment: Segment) => segment.x + segment.width / 2;
  for (const segment of [...segments].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const paragraph = paragraphs.findLast((candidate) => {
      const gap = segment.y - (candidate.y + candidate.height);
      return (
        (Math.abs(candidate.x - segment.x) < 3 || Math.abs(middle(candidate) - middle(segment)) < 3) &&
        gap > -2 &&
        gap < segment.height * 1.3
      );
    });
    if (paragraph) {
      paragraph.text = `${paragraph.text} ${segment.text}`;
      const right = Math.max(paragraph.x + paragraph.width, segment.x + segment.width);
      paragraph.x = Math.min(paragraph.x, segment.x);
      paragraph.width = right - paragraph.x;
      paragraph.height = segment.y + segment.height - paragraph.y;
    } else {
      paragraphs.push({ ...segment });
    }
  }
  return paragraphs;
}

/** Phrases on one line that sit close together, whatever their size, such as "4" "1/2" "bathrooms". */
export function phrasesOf(segments: Segment[]): Segment[] {
  return linesOf(segments).flatMap((line) => {
    const phrases: Segment[] = [];
    for (const segment of line) {
      const previous = phrases.at(-1);
      const gap = previous ? segment.x - (previous.x + previous.width) : Infinity;
      const size = Math.max(previous?.height ?? 0, segment.height);
      if (previous && gap < size * 0.75 && gap > size * -0.5) {
        previous.text = `${previous.text} ${segment.text}`;
        previous.width = segment.x + segment.width - previous.x;
        previous.height = Math.max(previous.height, segment.height);
      } else {
        phrases.push({ ...segment });
      }
    }
    return phrases;
  });
}

/** The heading with the lines it continues on, as in "Where new / friendships / form". */
export function titleOf(page: PageLayout): string | null {
  const heading = headingOf(page);
  if (!heading) {
    return null;
  }
  const lines = page.segments
    .filter((segment) => Math.abs(segment.height - heading.height) < heading.height * 0.08)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  const title: string[] = [];
  let bottom = lines[0]!.y;
  for (const line of lines) {
    if (line.y - bottom > heading.height * 1.6) {
      break;
    }
    title.push(line.text);
    bottom = line.y + line.height;
  }
  return squash(title.join(" "));
}

/** The left and right page of a spread, so that a plan on one is never read with the text of the other. */
export function halvesOf(page: PageLayout): Array<{ page: PageLayout; x: number }> {
  const middle = page.width / 2;
  return [0, middle].map((x) => ({
    x,
    page: {
      ...page,
      width: middle,
      segments: page.segments
        .filter((segment) => (segment.x + segment.width / 2 < middle) === (x === 0))
        .map((segment) => ({ ...segment, x: segment.x - x })),
      images: page.images
        .filter(({ box }) => (box.x + box.width / 2 < middle) === (x === 0))
        .map(({ id, box }) => ({ id, box: { ...box, x: box.x - x } })),
    },
  }));
}

/** The dominant line of a page when it is clearly larger than the body text. */
export function headingOf(page: PageLayout): Segment | null {
  const sizes = page.segments.map((segment) => segment.height).sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)] ?? 0;
  const largest = [...page.segments].sort((a, b) => b.height - a.height || a.y - b.y)[0];
  if (!largest) {
    return null;
  }
  return largest.height >= body * 1.3 || page.segments.length <= 3 ? largest : null;
}

const NOT_A_CAPTION =
  /^[\d\s|/–-]+$|©|\bwww\.|@|\b(?:indicative|illustrative|illustration purposes|computer[-\s]generated|artist[’']?s? impression|subject to change|not to scale|all rights reserved|page \d+)\b/i;

/** Short text beside a picture that names what it shows. Page numbers and legal lines are neither. */
export function captionFor(page: PageLayout, image: Box): string | null {
  const candidates = page.segments
    .filter(
      (segment) =>
        overlapX(segment, image) > 0 &&
        segment.height <= 16 &&
        segment.text.length <= 90 &&
        /^[\p{Lu}\d“"‘]/u.test(segment.text) &&
        !NOT_A_CAPTION.test(segment.text),
    )
    .map((segment) => {
      const below = segment.y - (image.y + image.height);
      const above = image.y - (segment.y + segment.height);
      return { segment, distance: below >= -2 ? below : above >= -2 ? above + 8 : Infinity };
    })
    .filter((candidate) => candidate.distance < 26)
    .sort((a, b) => a.distance - b.distance);
  return candidates[0]?.segment.text ?? null;
}

export function pageText(page: PageLayout): string {
  return linesOf(page.segments)
    .map((line) => line.map((segment) => segment.text).join("  "))
    .join("\n");
}
