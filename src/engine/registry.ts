import { aurelisShowroom } from "@/data/aurelis";
import { getProjectRepository } from "@/persistence";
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
 * Public loader. The Aurelis demonstration stays available from the local registry.
 * Other published developments are loaded from tenant-scoped persistence.
 * Drafts are never returned on the public route.
 */
export async function loadShowroomBySlug(slug: string): Promise<ShowroomConfig | null> {
  const local = getLocalShowroomBySlug(slug);
  if (local) {
    return local;
  }

  try {
    const repository = getProjectRepository();
    await repository.ensureReady();
    return repository.getPublishedShowroomBySlug(slug);
  } catch {
    return null;
  }
}
