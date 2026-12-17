// ============================================================
// BORN CARE — SERVER AUTHENTICATION, SESSION & RBAC GUARDS
// Independent from public website auth. Supports Supabase Auth
// and local persistent SQLite HTTP-only signed sessions.
// Public registration is disabled.
// ============================================================

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { hasCarePermission, roleRequiresProgrammeAssignment } from "../rbac";
import { resolveCareDriver } from "../supabase/config";
import { createCareSupabaseServerClient, createCareSupabaseServiceClient } from "../supabase/server";
import { getCareSqliteDb, verifyCarePasswordHash } from "./sqlite-db";
import type { CareRole, CareStaffUser } from "../types";

export const CARE_SESSION_COOKIE = "bf_care_session";
export const CARE_REAUTH_COOKIE = "bf_care_reauth";

const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours
const REAUTH_TTL_SECONDS = 60 * 10; // 10 minutes

let cachedSecret: string | null = null;

function getSessionSecret(): string {
  if (process.env.CARE_SESSION_SECRET && process.env.CARE_SESSION_SECRET.length >= 24) {
    return process.env.CARE_SESSION_SECRET;
  }
  if (cachedSecret) return cachedSecret;

  const secretPath = path.resolve(process.cwd(), ".private", ".care-session-secret");
  if (fs.existsSync(secretPath)) {
    const existing = fs.readFileSync(secretPath, "utf-8").trim();
    if (existing.length >= 24) {
      cachedSecret = existing;
      return existing;
    }
  }

  const fresh = crypto.randomBytes(32).toString("hex");
  try {
    fs.mkdirSync(path.dirname(secretPath), { recursive: true });
    fs.writeFileSync(secretPath, fresh, { encoding: "utf-8", mode: 0o600 });
  } catch {
    // Serverless read-only filesystems (e.g. Vercel) cannot write to process.cwd()/.private
  }
  cachedSecret = fresh;
  return fresh;
}

function signPayload(payloadObj: Record<string, unknown>): string {
  const encoded = Buffer.from(JSON.stringify(payloadObj), "utf-8").toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyToken<T extends Record<string, unknown>>(token: string | undefined | null): T | null {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;

  const expectedSig = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf-8")) as T;
    if (typeof parsed.exp === "number" && Date.now() / 1000 > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createCareSessionToken(user: CareStaffUser): string {
  const now = Math.floor(Date.now() / 1000);
  return signPayload({
    sub: user.id,
    email: user.email,
    role: user.role,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  });
}

export function createCareReauthToken(userId: string): string {
  const now = Math.floor(Date.now() / 1000);
  return signPayload({
    sub: userId,
    purpose: "care_step_up_reauth",
    iat: now,
    exp: now + REAUTH_TTL_SECONDS,
  });
}

export async function authenticateCareUser(
  email: string,
  password: string
): Promise<{ user: CareStaffUser | null; error?: string }> {
  const driver = resolveCareDriver();
  const cleanEmail = email.trim().toLowerCase();

  if (driver === "supabase") {
    const supabase = await createCareSupabaseServerClient();
    if (!supabase) {
      return { user: null, error: "Supabase auth client unavailable." };
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error || !data.user) {
      return { user: null, error: "Invalid email address or password." };
    }

    const { data: profile, error: profError } = await supabase
      .from("care_staff_users")
      .select("id, email, full_name, role, phone, is_active, created_at, updated_at")
      .eq("id", data.user.id)
      .single();

    if (profError || !profile || !profile.is_active) {
      await supabase.auth.signOut();
      return { user: null, error: "This account is inactive or lacks BORN CARE access." };
    }

    return {
      user: {
        id: String(profile.id),
        email: String(profile.email),
        full_name: String(profile.full_name),
        role: profile.role as CareRole,
        phone: profile.phone ? String(profile.phone) : null,
        is_active: Boolean(profile.is_active),
        created_at: String(profile.created_at),
        updated_at: String(profile.updated_at),
      },
    };
  }

  const db = getCareSqliteDb();
  const row = db
    .prepare(
      "SELECT id, email, full_name, role, phone, password_hash, is_active, created_at, updated_at FROM care_staff_users WHERE lower(email) = ?"
    )
    .get(cleanEmail);

  if (!row || !row.is_active) {
    return { user: null, error: "Invalid email address or password." };
  }

  const valid = verifyCarePasswordHash(password, String(row.password_hash));
  if (!valid) {
    return { user: null, error: "Invalid email address or password." };
  }

  return {
    user: {
      id: String(row.id),
      email: String(row.email),
      full_name: String(row.full_name),
      role: row.role as CareRole,
      phone: row.phone ? String(row.phone) : null,
      is_active: Boolean(row.is_active),
      created_at: String(row.created_at),
      updated_at: String(row.updated_at),
    },
  };
}

export async function getCurrentCareUser(): Promise<CareStaffUser | null> {
  let driver: "supabase" | "local_sqlite";
  try {
    driver = resolveCareDriver();
  } catch {
    return null;
  }

  if (driver === "supabase") {
    const supabase = await createCareSupabaseServerClient();
    if (!supabase) return null;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    const { data: profile } = await supabase
      .from("care_staff_users")
      .select("id, email, full_name, role, phone, is_active, created_at, updated_at")
      .eq("id", user.id)
      .single();

    if (!profile || !profile.is_active) return null;
    return {
      id: String(profile.id),
      email: String(profile.email),
      full_name: String(profile.full_name),
      role: profile.role as CareRole,
      phone: profile.phone ? String(profile.phone) : null,
      is_active: Boolean(profile.is_active),
      created_at: String(profile.created_at),
      updated_at: String(profile.updated_at),
    };
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(CARE_SESSION_COOKIE)?.value;
  const payload = verifyToken<{ sub: string }>(token);
  if (!payload?.sub) return null;

  const db = getCareSqliteDb();
  const row = db
    .prepare(
      "SELECT id, email, full_name, role, phone, is_active, created_at, updated_at FROM care_staff_users WHERE id = ?"
    )
    .get(payload.sub);

  if (!row || !row.is_active) return null;
  return {
    id: String(row.id),
    email: String(row.email),
    full_name: String(row.full_name),
    role: row.role as CareRole,
    phone: row.phone ? String(row.phone) : null,
    is_active: Boolean(row.is_active),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export async function getAssignedScopesForUser(user: CareStaffUser): Promise<{
  unrestricted: boolean;
  programmeIds: string[];
  groupIdsByProgramme: Map<string, Set<string> | null>;
}> {
  if (!roleRequiresProgrammeAssignment(user.role)) {
    return { unrestricted: true, programmeIds: [], groupIdsByProgramme: new Map() };
  }

  const driver = resolveCareDriver();
  let rows: Record<string, unknown>[] = [];
  if (driver === "supabase") {
    const supabase = createCareSupabaseServiceClient();
    if (supabase) {
      const { data } = await supabase
        .from("care_staff_assignments")
        .select("programme_id, group_id")
        .eq("user_id", user.id)
        .eq("is_active", true);
      rows = (data || []) as Record<string, unknown>[];
    }
  } else {
    const db = getCareSqliteDb();
    rows = db
      .prepare("SELECT programme_id, group_id FROM care_staff_assignments WHERE user_id = ? AND is_active = 1")
      .all(user.id);
  }

  const groupIdsByProgramme = new Map<string, Set<string> | null>();
  for (const r of rows) {
    const progId = String(r.programme_id);
    const grpId = r.group_id ? String(r.group_id) : null;
    if (!grpId) {
      groupIdsByProgramme.set(progId, null); // null means entire programme
    } else {
      const existing = groupIdsByProgramme.get(progId);
      if (existing !== null) {
        const set = existing || new Set<string>();
        set.add(grpId);
        groupIdsByProgramme.set(progId, set);
      }
    }
  }

  return {
    unrestricted: false,
    programmeIds: Array.from(groupIdsByProgramme.keys()),
    groupIdsByProgramme,
  };
}

export async function userCanAccessProgrammeOrGroup(
  user: CareStaffUser,
  programmeId: string,
  groupId?: string | null
): Promise<boolean> {
  const scopes = await getAssignedScopesForUser(user);
  if (scopes.unrestricted) return true;
  if (!scopes.groupIdsByProgramme.has(programmeId)) return false;
  const allowedGroups = scopes.groupIdsByProgramme.get(programmeId);
  if (allowedGroups === null) return true; // assigned to whole programme
  if (!groupId) return true; // programme-level view allowed for assigned staff, group rows filtered
  return allowedGroups?.has(groupId) ?? false;
}

export async function hasValidCareReauth(userId: string): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(CARE_REAUTH_COOKIE)?.value;
  const payload = verifyToken<{ sub: string; purpose: string }>(token);
  return Boolean(payload && payload.sub === userId && payload.purpose === "care_step_up_reauth");
}

export async function requireCareApiSession(
  requiredPermission?: string,
  options?: { requireReauth?: boolean }
): Promise<{ user: CareStaffUser; errorResponse?: never } | { user?: never; errorResponse: NextResponse }> {
  const user = await getCurrentCareUser();
  if (!user) {
    return {
      errorResponse: NextResponse.json(
        { error: "Authentication required. Please sign in to BORN CARE." },
        { status: 401 }
      ),
    };
  }

  if (requiredPermission && !hasCarePermission(user.role, requiredPermission)) {
    return {
      errorResponse: NextResponse.json(
        { error: `Access denied: your role (${user.role.replace(/_/g, " ")}) does not permit '${requiredPermission}'.` },
        { status: 403 }
      ),
    };
  }

  if (options?.requireReauth) {
    const ok = await hasValidCareReauth(user.id);
    if (!ok) {
      return {
        errorResponse: NextResponse.json(
          {
            error: "Please verify your password again before completing this sensitive change.",
            code: "REAUTH_REQUIRED",
          },
          { status: 428 }
        ),
      };
    }
  }

  return { user };
}

export function attachCareSessionCookie(response: NextResponse, user: CareStaffUser): void {
  if (resolveCareDriver() === "supabase") {
    return;
  }
  const token = createCareSessionToken(user);
  response.cookies.set(CARE_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
    secure: process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_CARE_SITE_URL?.startsWith("https://"),
  });
}

export function attachCareReauthCookie(response: NextResponse, userId: string): void {
  const token = createCareReauthToken(userId);
  response.cookies.set(CARE_REAUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: REAUTH_TTL_SECONDS,
    secure: process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_CARE_SITE_URL?.startsWith("https://"),
  });
}

export function clearCareSessionCookies(response: NextResponse): void {
  response.cookies.set(CARE_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  response.cookies.set(CARE_REAUTH_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
