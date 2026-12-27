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

export type PageLayout = {
  number: number;
  width: number;
  height: number;
  segments: Segment[];
  images: Array<{ id: string; box: Box }>;
};

/** Joins glyph runs into phrases, splitting where a gap suggests another column. */
export function joinRuns(runs: Segment[]): Segment[] {
  const ordered = runs
    .filter((run) => run.text.trim().length > 0)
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
      if (previous && gap < Math.max(previous.height, run.height) * 0.7) {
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

/** Text blocks with the same left edge, size and line spacing. */
export function paragraphsOf(segments: Segment[]): Segment[] {
  const paragraphs: Segment[] = [];
  for (const segment of [...segments].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const paragraph = paragraphs.findLast((candidate) => {
      const gap = segment.y - (candidate.y + candidate.height);
      return (
        Math.abs(candidate.x - segment.x) < 3 && gap > -2 && gap < segment.height * 0.95
      );
    });
    if (paragraph) {
      paragraph.text = `${paragraph.text} ${segment.text}`;
      paragraph.width = Math.max(paragraph.width, segment.width);
      paragraph.height = segment.y + segment.height - paragraph.y;
    } else {
      paragraphs.push({ ...segment });
    }
  }
  return paragraphs;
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

export function captionFor(page: PageLayout, image: Box): string | null {
  const candidates = page.segments
    .filter((segment) => overlapX(segment, image) > 0 && segment.height <= 16 && segment.text.length <= 90)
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
