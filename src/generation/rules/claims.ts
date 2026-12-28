import { pageText, type PageLayout } from "../pdf/layout";
import type { Recognition } from "../vision/subjects";

/** Brochures name their amenities on one page and picture them on the next few. */
const NEARBY = 5;

/** Developers introduce themselves with pictures of other buildings. */
const ABOUT_DEVELOPER =
  /\b(?:renowned|leading|award[- ]winning|established|visionary) (?:property |real estate )?developers?\b|\bsince our (?:establishment|foundation|inception)\b|\b(?:our|other|previous|completed) (?:projects|developments|portfolio)\b|\babout the developer\b/i;

/**
 * Whether the words around a picture bear out what it seems to show. Brochures also picture cafés in the
 * neighbourhood and buildings elsewhere, and offering those to buyers would promise what is not there.
 */
export function isBorneOut(recognition: Recognition | null | undefined, page: PageLayout, pages: PageLayout[]): boolean {
  if (!recognition) {
    return true;
  }
  if (["exterior", "aerial", "interior", "amenity"].includes(recognition.category) && ABOUT_DEVELOPER.test(pageText(page))) {
    return false;
  }
  const { saidAs } = recognition;
  return !saidAs || pages.some((other) => Math.abs(other.number - page.number) <= NEARBY && saidAs.test(pageText(other)));
}
