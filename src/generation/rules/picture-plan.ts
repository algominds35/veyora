import type { PlanRoom } from "../model";
import type { PageLayout } from "../pdf/layout";
import type { WrittenText } from "../vision/text-reader";
import { squash } from "../vocabulary";
import type { ListedRoom } from "./home-sheets";
import { planLabels, toPlanRooms } from "./media";

/** Below this the letters are more likely shading or furniture than words. */
const LEGIBLE = 62;

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next.push(Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    row = next;
  }
  return row[b.length]!;
}

/** The listed room a line stands for, allowing for a few letters read wrongly but never a number. */
function listedRoom(text: string, listed: ListedRoom[]): ListedRoom | undefined {
  const read = plain(text);
  const digits = read.replace(/\D/g, "");
  const [best, next] = listed
    .map((room) => ({
      room,
      misread: Math.min(
        ...room.written.map(plain).map((name) => (name.replace(/\D/g, "") === digits ? distance(read, name) / Math.max(1, name.length) : 1)),
      ),
    }))
    .sort((a, b) => a.misread - b.misread);
  return best && best.misread <= 0.34 && best.misread < (next?.misread ?? 1) ? best.room : undefined;
}

/** The only listed room with this measurement. The decimal point is the mark most often lost in reading. */
function measuredRoom(text: string, listed: ListedRoom[]): ListedRoom | undefined {
  const digits = text.match(/\d[\d.,]*\d/)?.[0].replace(/\D/g, "");
  if (!digits) {
    return undefined;
  }
  const matches = listed.filter(({ areaSqm }) => areaSqm && [0, 1, 2].some((places) => Math.abs(Number(digits) / 10 ** places - areaSqm) < 0.001));
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * Finds the rooms on a plan that is a picture, from the names written in it. A home's own list of rooms,
 * when there is one, corrects the spelling and gives the measurements.
 */
export function roomsInPicture(
  written: WrittenText[],
  size: { width: number; height: number },
  listed: ListedRoom[] = [],
): PlanRoom[] {
  const found = new Map<ListedRoom, WrittenText>();
  for (const match of [listedRoom, measuredRoom]) {
    const taken = new Set(found.keys());
    for (const line of written) {
      const room = match(line.text, listed);
      if (room && !taken.has(room) && (found.get(room)?.confidence ?? -1) < line.confidence) {
        found.set(room, line);
      }
    }
  }
  const named = [...found].map(([room, line]) => ({
    name: room.name,
    kind: room.kind,
    areaSqm: room.areaSqm,
    x: line.x + line.width / 2,
    y: line.y + line.height / 2,
    confidence: "supported" as const,
  }));
  if (listed.length > 0 && named.length > 0) {
    return named;
  }

  const page: PageLayout = {
    number: 1,
    ...size,
    images: [],
    segments: written
      .filter(({ text, confidence }) => confidence >= LEGIBLE || (/\d/.test(text) && confidence >= 40))
      .map(({ text, x, y, width, height }) => ({
        text: squash(text.replace(/^[^\p{L}\d]+|[^\p{L}\d²)]+$/gu, "")),
        x: x * size.width,
        y: y * size.height,
        width: width * size.width,
        height: height * size.height,
      })),
  };
  return toPlanRooms(planLabels(page), page, { x: 0, y: 0, width: 1, height: 1 });
}
