import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { isCareSupabaseConfigured } from "./config";

export async function createCareSupabaseServerClient() {
  if (!isCareSupabaseConfigured()) {
    return null;
  }

  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_CARE_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_CARE_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch {
            // Read-only Server Component render
          }
        },
      },
    }
  );
}

export function createCareSupabaseServiceClient() {
  if (!isCareSupabaseConfigured()) {
    return null;
  }
  const url = process.env.NEXT_PUBLIC_CARE_SUPABASE_URL;
  const serviceKey = process.env.CARE_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey || serviceKey.includes("your-born-care")) {
    return null;
  }

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
