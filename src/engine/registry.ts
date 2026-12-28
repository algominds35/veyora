import { aurelisShowroom } from "@/data/aurelis";
import solenneShowroom from "@/data/solenne.json";
import { parseShowroomConfig } from "./parse";
import type { ShowroomConfig } from "./schema";

/** This preview only shows finished showrooms, so nothing is stored or uploaded. */
const localShowrooms: ShowroomConfig[] = [parseShowroomConfig(aurelisShowroom), parseShowroomConfig(solenneShowroom)];

export function listLocalShowrooms(): ShowroomConfig[] {
  return localShowrooms;
}

export function getLocalShowroomBySlug(slug: string): ShowroomConfig | null {
  return localShowrooms.find((showroom) => showroom.slug === slug) ?? null;
}

export async function loadShowroomBySlug(slug: string): Promise<ShowroomConfig | null> {
  return getLocalShowroomBySlug(slug);
}
