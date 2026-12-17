// ============================================================
// BORN CARE — IMMUTABLE AUDIT LOG WRITER
// ============================================================

import crypto from "node:crypto";
import { resolveCareDriver } from "../supabase/config";
import { createCareSupabaseServiceClient } from "../supabase/server";
import { getCareSqliteDb } from "./sqlite-db";
import type { AuditEvent, CareStaffUser } from "../types";

export async function recordCareAuditEvent(params: {
  actor?: Pick<CareStaffUser, "id" | "email" | "role"> | null;
  action: string;
  entityType: string;
  entityId: string;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string | null;
  ipAddress?: string | null;
}): Promise<void> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const prevJson = params.previousValue !== undefined ? JSON.stringify(params.previousValue) : null;
  const newJson = params.newValue !== undefined ? JSON.stringify(params.newValue) : null;

  const driver = resolveCareDriver();
  if (driver === "supabase") {
    const supabase = createCareSupabaseServiceClient();
    if (!supabase) return;
    await supabase.from("care_audit_events").insert({
      id,
      actor_id: params.actor?.id ?? null,
      actor_email: params.actor?.email ?? null,
      actor_role: params.actor?.role ?? null,
      action: params.action,
      entity_type: params.entityType,
      entity_id: params.entityId,
      previous_value: params.previousValue ?? null,
      new_value: params.newValue ?? null,
      reason: params.reason ?? null,
      ip_address: params.ipAddress ?? null,
      created_at: now,
    });
    return;
  }

  const db = getCareSqliteDb();
  db.prepare(`
    INSERT INTO care_audit_events (
      id, actor_id, actor_email, actor_role, action, entity_type, entity_id,
      previous_value, new_value, reason, ip_address, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    params.actor?.id ?? null,
    params.actor?.email ?? null,
    params.actor?.role ?? null,
    params.action,
    params.entityType,
    params.entityId,
    prevJson,
    newJson,
    params.reason ?? null,
    params.ipAddress ?? null,
    now
  );
}

export async function listCareAuditEvents(filters?: {
  action?: string;
  entityType?: string;
  limit?: number;
}): Promise<AuditEvent[]> {
  const limit = Math.min(Math.max(filters?.limit ?? 100, 1), 500);
  const driver = resolveCareDriver();

  if (driver === "supabase") {
    const supabase = createCareSupabaseServiceClient();
    if (!supabase) return [];
    let query = supabase
      .from("care_audit_events")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (filters?.action) query = query.eq("action", filters.action);
    if (filters?.entityType) query = query.eq("entity_type", filters.entityType);
    const { data } = await query;
    return (data || []).map((row) => ({
      id: String(row.id),
      actor_id: row.actor_id ? String(row.actor_id) : null,
      actor_email: row.actor_email ? String(row.actor_email) : null,
      actor_role: row.actor_role ? String(row.actor_role) : null,
      action: String(row.action),
      entity_type: String(row.entity_type),
      entity_id: String(row.entity_id),
      previous_value: row.previous_value ? JSON.stringify(row.previous_value) : null,
      new_value: row.new_value ? JSON.stringify(row.new_value) : null,
      reason: row.reason ? String(row.reason) : null,
      ip_address: row.ip_address ? String(row.ip_address) : null,
      created_at: String(row.created_at),
    }));
  }

  const db = getCareSqliteDb();
  const conditions: string[] = [];
  const args: unknown[] = [];
  if (filters?.action) {
    conditions.push("action = ?");
    args.push(filters.action);
  }
  if (filters?.entityType) {
    conditions.push("entity_type = ?");
    args.push(filters.entityType);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  args.push(limit);

  const rows = db
    .prepare(`SELECT * FROM care_audit_events ${where} ORDER BY created_at DESC LIMIT ?`)
    .all(...args);

  return rows.map((row) => ({
    id: String(row.id),
    actor_id: row.actor_id ? String(row.actor_id) : null,
    actor_email: row.actor_email ? String(row.actor_email) : null,
    actor_role: row.actor_role ? String(row.actor_role) : null,
    action: String(row.action),
    entity_type: String(row.entity_type),
    entity_id: String(row.entity_id),
    previous_value: row.previous_value ? String(row.previous_value) : null,
    new_value: row.new_value ? String(row.new_value) : null,
    reason: row.reason ? String(row.reason) : null,
    ip_address: row.ip_address ? String(row.ip_address) : null,
    created_at: String(row.created_at),
  }));
}
