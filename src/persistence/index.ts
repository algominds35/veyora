import { persistenceMode } from "./config";
import { LocalProjectRepository } from "./local-store";
import type { ProjectRepository } from "./repository";
import { SupabaseProjectRepository } from "./supabase-store";

let repository: ProjectRepository | null = null;

export function getProjectRepository(): ProjectRepository {
  if (!repository) {
    repository =
      persistenceMode() === "supabase"
        ? new SupabaseProjectRepository()
        : new LocalProjectRepository();
  }
  return repository;
}

export function resetProjectRepositoryForTests(): void {
  repository = null;
}
