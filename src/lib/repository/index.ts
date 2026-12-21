import type { DerasRepository } from "@/lib/repository/types";
import { LocalRepository } from "@/lib/repository/local";
import { SupabaseRepository, validSupabaseEnvironment } from "@/lib/repository/supabase";

let singleton: DerasRepository | null = null;

/** No network client or writable directory is created at module import/build time. */
export function getRepository(): DerasRepository {
  if (!singleton) singleton = validSupabaseEnvironment() ? new SupabaseRepository() : new LocalRepository();
  return singleton;
}

export function resetRepositoryForTest(): void {
  singleton = null;
}
