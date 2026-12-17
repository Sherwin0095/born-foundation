import { NextResponse } from "next/server";
import { getCurrentCareUser } from "@/lib/care/server/auth";
import { getCareSqliteDb } from "@/lib/care/server/sqlite-db";
import { resolveCareDriver } from "@/lib/care/supabase/config";

export async function GET() {
  const backendDriver = resolveCareDriver();
  if (backendDriver === "local_sqlite") {
    getCareSqliteDb();
  }
  const user = await getCurrentCareUser();
  return NextResponse.json({
    authenticated: Boolean(user),
    user,
    backendDriver,
  });
}
