export type PersistenceMode = "local" | "supabase";

export function supabaseUrl(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
}

export function supabaseServiceRoleKey(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
}

export function supabaseAnonKey(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
}

export function persistenceMode(): PersistenceMode {
  const url = supabaseUrl();
  const serviceRole = supabaseServiceRoleKey();
  if (!url && !serviceRole) {
    return "local";
  }
  if (!url || !serviceRole) {
    throw new Error(
      "Supabase is partially configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY together, or leave both empty to use local persistence.",
    );
  }
  return "supabase";
}
