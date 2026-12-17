// ============================================================
// BORN CARE — ISOLATED SUPABASE CONFIGURATION
// Uses dedicated BORN CARE environment variables, completely
// isolated from the public website database configuration.
// ============================================================

export function isCareSupabaseConfigured(): boolean {
  const offline = process.env.NEXT_PUBLIC_CARE_OFFLINE_MODE === "true";
  if (offline) return false;

  const url = process.env.NEXT_PUBLIC_CARE_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_CARE_SUPABASE_ANON_KEY;

  if (!url || !anonKey) return false;
  if (
    url.includes("localhost:54321") ||
    url.includes("your-born-care") ||
    url.includes("your-project") ||
    anonKey === "offline-mode" ||
    anonKey.includes("your-born-care")
  ) {
    return false;
  }
  return url.startsWith("https://");
}

export type CareBackendDriver = "supabase" | "local_sqlite";

export function resolveCareDriver(): CareBackendDriver {
  if (isCareSupabaseConfigured()) {
    return "supabase";
  }

  const allowLocalDb =
    process.env.NEXT_PUBLIC_CARE_OFFLINE_MODE === "true" ||
    process.env.ALLOW_LOCAL_CARE_DB === "true" ||
    process.env.NODE_ENV !== "production";

  if (!allowLocalDb) {
    throw new Error(
      "BORN CARE persistence is misconfigured: live Supabase credentials are missing and local SQLite mode is disabled in production."
    );
  }

  return "local_sqlite";
}
