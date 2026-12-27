import { aurelisShowroom } from "@/data/aurelis";
import { parseShowroomConfig } from "./parse";
import type { ShowroomConfig } from "./schema";

const localShowrooms: ShowroomConfig[] = [parseShowroomConfig(aurelisShowroom)];

export function listLocalShowrooms(): ShowroomConfig[] {
  return localShowrooms;
}

export function getLocalShowroomBySlug(slug: string): ShowroomConfig | null {
  return localShowrooms.find((showroom) => showroom.slug === slug) ?? null;
}

/**
 * Phase 1 loader. Later phases replace this with a tenant-scoped database read
 * while keeping the same ShowroomConfig contract and renderer.
 */
export async function loadShowroomBySlug(slug: string): Promise<ShowroomConfig | null> {
  return getLocalShowroomBySlug(slug);
}
