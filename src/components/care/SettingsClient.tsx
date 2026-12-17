"use client";

import React, { useState } from "react";
import { Plus, Trash2, CheckCircle2, AlertCircle, ShieldCheck, Cpu } from "lucide-react";
import { Badge, Button, Card, Input, Select } from "@/components/care/ui";
import { CARE_ROLES, hasCarePermission } from "@/lib/care/rbac";
import type {
  AttendanceSettings,
  CareGroup,
  CareHoliday,
  CareProgramme,
  CareRole,
  CareStaffUser,
  ExternalDeviceToken,
  ParticipantType,
  StaffAssignment,
} from "@/lib/care/types";

export function SettingsClient({
  user,
  initialSettings,
  initialProgrammes,
  initialGroups,
  initialHolidays,
  initialUsers,
  initialAssignments,
  deviceTokens,
}: {
  user: CareStaffUser;
  initialSettings: AttendanceSettings;
  initialProgrammes: CareProgramme[];
  initialGroups: CareGroup[];
  initialHolidays: CareHoliday[];
  initialUsers: CareStaffUser[];
  initialAssignments: StaffAssignment[];
  deviceTokens: ExternalDeviceToken[];
}) {
  const [settings, setSettings] = useState(initialSettings);
  const [programmes, setProgrammes] = useState(initialProgrammes);
  const [groups, setGroups] = useState(initialGroups);
  const [holidays, setHolidays] = useState(initialHolidays);
  const [users, setUsers] = useState(initialUsers);
  const [assignments, setAssignments] = useState(initialAssignments);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  // New Programme
  const [progCode, setProgCode] = useState("");
  const [progName, setProgName] = useState("");
  const [progCat, setProgCat] = useState("education");
  const [progPartType, setProgPartType] = useState<ParticipantType>("beneficiary");
  const [progTimeTrack, setProgTimeTrack] = useState(false);

  // New Group
  const [grpProgId, setGrpProgId] = useState(initialProgrammes[0]?.id || "");
  const [grpCode, setGrpCode] = useState("");
  const [grpName, setGrpName] = useState("");
  const [grpSchedule, setGrpSchedule] = useState("");

  // New Holiday
  const [holDate, setHolDate] = useState("");
  const [holTitle, setHolTitle] = useState("");
  const [holType, setHolType] = useState<CareHoliday["holiday_type"]>("organisation_holiday");

  // New Staff User
  const [staffEmail, setStaffEmail] = useState("");
  const [staffName, setStaffName] = useState("");
  const [staffRole, setStaffRole] = useState<CareRole>("attendance_staff");
  const [staffPass, setStaffPass] = useState("");

  // New Assignment
  const [asgUserId, setAsgUserId] = useState(initialUsers[0]?.id || "");
  const [asgProgId, setAsgProgId] = useState(initialProgrammes[0]?.id || "");
  const [asgGrpId, setAsgGrpId] = useState("");

  const canManageSettings = hasCarePermission(user.role, "manage_settings");
  const canManageProgs = hasCarePermission(user.role, "manage_programmes");
  const canManageGroups = hasCarePermission(user.role, "manage_groups");
  const canManageHolidays = hasCarePermission(user.role, "manage_holidays");
  const canManageUsers = hasCarePermission(user.role, "manage_users");

  async function saveRules(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/care/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "rules",
          present_counts_as_attended: settings.present_counts_as_attended,
          late_counts_as_attended: settings.late_counts_as_attended,
          late_weight_percent: settings.late_weight_percent,
          authorised_leave_mode: settings.authorised_leave_mode,
          excused_mode: settings.excused_mode,
          not_applicable_excluded: settings.not_applicable_excluded,
          unmarked_excluded_before_finalise: settings.unmarked_excluded_before_finalise,
          default_late_threshold_minutes: settings.default_late_threshold_minutes,
          allow_real_beneficiary_entry: settings.allow_real_beneficiary_entry,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: json.error || "Failed to update settings." });
        return;
      }
      setSettings(json.settings);
      setFeedback({ type: "success", text: "Attendance rules saved." });
    } finally {
      setSaving(false);
    }
  }

  async function addProgramme(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/care/programmes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "programme",
          code: progCode,
          name: progName,
          category: progCat,
          participant_category: progPartType,
          requires_check_in_out: progTimeTrack,
          grace_period_minutes: settings.default_late_threshold_minutes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: json.error || "Unable to create programme." });
        return;
      }
      setProgrammes((prev) => [...prev, json.programme]);
      setProgCode("");
      setProgName("");
      setFeedback({ type: "success", text: `Created programme ${json.programme.name}.` });
    } finally {
      setSaving(false);
    }
  }

  async function addGroup(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/care/programmes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "group",
          programme_id: grpProgId,
          code: grpCode,
          name: grpName,
          schedule_note: grpSchedule || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: json.error || "Unable to create group." });
        return;
      }
      setGroups((prev) => [...prev, json.group]);
      setGrpCode("");
      setGrpName("");
      setGrpSchedule("");
      setFeedback({ type: "success", text: `Created group ${json.group.name}.` });
    } finally {
      setSaving(false);
    }
  }

  async function addHoliday(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/care/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "holiday",
          holiday_date: holDate,
          title: holTitle,
          holiday_type: holType,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: json.error || "Unable to add holiday." });
        return;
      }
      setHolidays((prev) => [...prev, json.holiday]);
      setHolDate("");
      setHolTitle("");
      setFeedback({ type: "success", text: `Added holiday ${json.holiday.title}.` });
    } finally {
      setSaving(false);
    }
  }

  async function removeHoliday(id: string) {
    const res = await fetch(`/api/care/settings?kind=holiday&id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      setHolidays((prev) => prev.filter((h) => h.id !== id));
      setFeedback({ type: "success", text: "Holiday removed." });
    }
  }

  async function addStaffUser(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/care/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "create_user",
          email: staffEmail,
          full_name: staffName,
          role: staffRole,
          password: staffPass,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: json.error || "Failed to create staff account." });
        return;
      }
      setUsers((prev) => [...prev, json.user]);
      setStaffEmail("");
      setStaffName("");
      setStaffPass("");
      setFeedback({ type: "success", text: `Created account for ${json.user.email}.` });
    } finally {
      setSaving(false);
    }
  }

  async function addAssignment(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/care/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "assign_staff",
          user_id: asgUserId,
          programme_id: asgProgId,
          group_id: asgGrpId || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: json.error || "Failed to assign scope." });
        return;
      }
      setAssignments((prev) => [json.assignment, ...prev]);
      setFeedback({ type: "success", text: "Staff programme assignment saved." });
    } finally {
      setSaving(false);
    }
  }

  async function removeAssignment(id: string) {
    const res = await fetch(`/api/care/settings?kind=assignment&id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      setAssignments((prev) => prev.filter((a) => a.id !== id));
    }
  }

  const progById = new Map(programmes.map((p) => [p.id, p]));
  const grpById = new Map(groups.map((g) => [g.id, g]));
  const usrById = new Map(users.map((u) => [u.id, u]));

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-border p-5">
        <h1 className="text-xl sm:text-2xl font-bold text-main-text">System Settings & Administration</h1>
        <p className="text-xs sm:text-sm text-secondary-text mt-1">
          Configure programmes, groups, holidays, attendance percentage rules, staff permissions, and safeguarding controls without code changes.
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-center gap-2 ${
            feedback.type === "error"
              ? "bg-red-50 border-red-200 text-red-900"
              : "bg-emerald-50 border-emerald-200 text-emerald-900"
          }`}
        >
          {feedback.type === "error" ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          {feedback.text}
        </div>
      )}

      {/* Attendance Calculation Rules */}
      <Card className="p-5">
        <h2 className="text-base font-bold text-main-text mb-4 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-forest-green" />
          Attendance Calculation & Safeguarding Rules
        </h2>
        <form onSubmit={saveRules} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input
              label="Late Weight (%)"
              type="number"
              min={0}
              max={100}
              disabled={!canManageSettings}
              value={settings.late_weight_percent}
              onChange={(e) => setSettings({ ...settings, late_weight_percent: Number(e.target.value) })}
            />
            <Input
              label="Default Late Threshold (minutes)"
              type="number"
              min={0}
              max={180}
              disabled={!canManageSettings}
              value={settings.default_late_threshold_minutes}
              onChange={(e) =>
                setSettings({ ...settings, default_late_threshold_minutes: Number(e.target.value) })
              }
            />
            <Select
              label="Authorised Leave Handling"
              disabled={!canManageSettings}
              value={settings.authorised_leave_mode}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  authorised_leave_mode: e.target.value as AttendanceSettings["authorised_leave_mode"],
                })
              }
              options={[
                { value: "exclude_from_denominator", label: "Exclude from denominator" },
                { value: "count_as_absent", label: "Count in denominator as non-attended" },
                { value: "count_as_neutral", label: "Count as attended (neutral)" },
              ]}
            />
          </div>

          <div className="flex flex-wrap gap-6 text-xs text-main-text">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canManageSettings}
                checked={settings.late_counts_as_attended}
                onChange={(e) => setSettings({ ...settings, late_counts_as_attended: e.target.checked })}
                className="accent-forest-green"
              />
              Late arrivals count toward attended percentage
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canManageSettings}
                checked={settings.unmarked_excluded_before_finalise}
                onChange={(e) =>
                  setSettings({ ...settings, unmarked_excluded_before_finalise: e.target.checked })
                }
                className="accent-forest-green"
              />
              Keep Unmarked distinct from Absent before session finalisation
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                disabled={!canManageSettings}
                checked={settings.allow_real_beneficiary_entry}
                onChange={(e) => setSettings({ ...settings, allow_real_beneficiary_entry: e.target.checked })}
                className="accent-forest-green"
              />
              <strong>Production Sign-off:</strong> Allow real beneficiary data entry (keep unchecked during testing)
            </label>
          </div>

          {canManageSettings && (
            <Button type="submit" size="sm" disabled={saving}>
              Save Rules
            </Button>
          )}
        </form>
      </Card>

      {/* Programmes & Groups */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-5 space-y-4">
          <h2 className="text-base font-bold text-main-text">Programmes ({programmes.length})</h2>
          <ul className="space-y-2 text-xs">
            {programmes.map((p) => (
              <li key={p.id} className="p-2.5 rounded-lg border border-border bg-surface-muted/40 flex items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-main-text">{p.name}</span>
                  <span className="text-secondary-text ml-2">({p.code} • {p.participant_category})</span>
                </div>
                <Badge variant={p.requires_check_in_out ? "info" : "neutral"}>
                  {p.requires_check_in_out ? "Check-in/out" : "Status only"}
                </Badge>
              </li>
            ))}
          </ul>

          {canManageProgs && (
            <form onSubmit={addProgramme} className="pt-3 border-t border-border space-y-3">
              <p className="text-xs font-bold text-main-text">Add New Programme</p>
              <div className="grid grid-cols-2 gap-2">
                <Input label="Code" required value={progCode} onChange={(e) => setProgCode(e.target.value)} placeholder="NUT-01" />
                <Input label="Name" required value={progName} onChange={(e) => setProgName(e.target.value)} placeholder="Nutrition Support" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Input label="Category Key" required value={progCat} onChange={(e) => setProgCat(e.target.value)} />
                <Select
                  label="Participant Type"
                  value={progPartType}
                  onChange={(e) => setProgPartType(e.target.value as ParticipantType)}
                  options={[
                    { value: "beneficiary", label: "Beneficiary (Children)" },
                    { value: "women_participant", label: "Women Development" },
                    { value: "staff", label: "Staff" },
                    { value: "volunteer", label: "Volunteer" },
                  ]}
                />
              </div>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={progTimeTrack}
                  onChange={(e) => setProgTimeTrack(e.target.checked)}
                  className="accent-forest-green"
                />
                Require check-in / check-out times
              </label>
              <Button type="submit" size="sm" disabled={saving}>
                <Plus className="w-4 h-4" />
                Add Programme
              </Button>
            </form>
          )}
        </Card>

        <Card className="p-5 space-y-4">
          <h2 className="text-base font-bold text-main-text">Groups & Batches ({groups.length})</h2>
          <ul className="space-y-2 text-xs max-h-60 overflow-y-auto">
            {groups.map((g) => (
              <li key={g.id} className="p-2.5 rounded-lg border border-border bg-surface-muted/40">
                <span className="font-semibold text-main-text">{g.name}</span>{" "}
                <span className="text-secondary-text">({g.code} • {progById.get(g.programme_id)?.name || ""})</span>
                {g.schedule_note && <p className="text-[11px] text-secondary-text mt-0.5">{g.schedule_note}</p>}
              </li>
            ))}
          </ul>

          {canManageGroups && (
            <form onSubmit={addGroup} className="pt-3 border-t border-border space-y-3">
              <p className="text-xs font-bold text-main-text">Add New Group / Batch</p>
              <Select
                label="Parent Programme"
                value={grpProgId}
                onChange={(e) => setGrpProgId(e.target.value)}
                options={programmes.map((p) => ({ value: p.id, label: p.name }))}
              />
              <div className="grid grid-cols-2 gap-2">
                <Input label="Group Code" required value={grpCode} onChange={(e) => setGrpCode(e.target.value)} placeholder="EDU-C" />
                <Input label="Group Name" required value={grpName} onChange={(e) => setGrpName(e.target.value)} placeholder="Evening Study Batch" />
              </div>
              <Input label="Schedule Note (Optional)" value={grpSchedule} onChange={(e) => setGrpSchedule(e.target.value)} placeholder="Mon-Fri 16:00-18:00 IST" />
              <Button type="submit" size="sm" disabled={saving}>
                <Plus className="w-4 h-4" />
                Add Group
              </Button>
            </form>
          )}
        </Card>
      </div>

      {/* Holidays */}
      <Card className="p-5 space-y-4">
        <h2 className="text-base font-bold text-main-text">Holidays & Non-Working Days</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {holidays.map((h) => (
            <div key={h.id} className="p-3 rounded-lg border border-border bg-surface-muted/40 flex items-start justify-between gap-2 text-xs">
              <div>
                <p className="font-semibold text-main-text">{h.title}</p>
                <p className="text-secondary-text">{h.holiday_date}</p>
              </div>
              {canManageHolidays && (
                <button
                  type="button"
                  onClick={() => removeHoliday(h.id)}
                  className="text-red-700 hover:text-red-900 p-1 cursor-pointer"
                  aria-label={`Delete ${h.title}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        {canManageHolidays && (
          <form onSubmit={addHoliday} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end pt-3 border-t border-border">
            <Input label="Holiday Date" type="date" required value={holDate} onChange={(e) => setHolDate(e.target.value)} />
            <Input label="Title" required value={holTitle} onChange={(e) => setHolTitle(e.target.value)} placeholder="Diwali Closure" />
            <Select
              label="Type"
              value={holType}
              onChange={(e) => setHolType(e.target.value as CareHoliday["holiday_type"])}
              options={[
                { value: "public_holiday", label: "Public Holiday" },
                { value: "organisation_holiday", label: "Organisation Holiday" },
                { value: "centre_closure", label: "Centre Closure" },
                { value: "non_working_day", label: "Non-working Day" },
              ]}
            />
            <Button type="submit" size="sm" disabled={saving}>
              Add Holiday
            </Button>
          </form>
        )}
      </Card>

      {/* Staff Users & Assignments (Super Admin only) */}
      {canManageUsers && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="p-5 space-y-4">
            <h2 className="text-base font-bold text-main-text">Staff Accounts & Roles ({users.length})</h2>
            <ul className="space-y-2 text-xs">
              {users.map((u) => (
                <li key={u.id} className="p-2.5 rounded-lg border border-border bg-surface-muted/40 flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-main-text">{u.full_name}</p>
                    <p className="text-secondary-text">{u.email}</p>
                  </div>
                  <Badge variant={u.is_active ? "default" : "neutral"}>{u.role.replace(/_/g, " ")}</Badge>
                </li>
              ))}
            </ul>
            <form onSubmit={addStaffUser} className="pt-3 border-t border-border space-y-3">
              <p className="text-xs font-bold text-main-text">Create Staff Account</p>
              <div className="grid grid-cols-2 gap-2">
                <Input label="Full Name" required value={staffName} onChange={(e) => setStaffName(e.target.value)} />
                <Input label="Email" type="email" required value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Select
                  label="Role"
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as CareRole)}
                  options={CARE_ROLES.map((r) => ({ value: r.value, label: r.label }))}
                />
                <Input label="Initial Password" type="password" required minLength={8} value={staffPass} onChange={(e) => setStaffPass(e.target.value)} />
              </div>
              <Button type="submit" size="sm" disabled={saving}>
                Create Staff Account
              </Button>
            </form>
          </Card>

          <Card className="p-5 space-y-4">
            <h2 className="text-base font-bold text-main-text">Programme & Group Staff Assignments</h2>
            <ul className="space-y-2 text-xs max-h-56 overflow-y-auto">
              {assignments.map((a) => (
                <li key={a.id} className="p-2.5 rounded-lg border border-border bg-surface-muted/40 flex items-center justify-between">
                  <div>
                    <span className="font-semibold">{usrById.get(a.user_id)?.full_name || a.user_id}</span>
                    <span className="text-secondary-text block">
                      {progById.get(a.programme_id)?.name || a.programme_id}
                      {a.group_id ? ` → ${grpById.get(a.group_id)?.name || a.group_id}` : " (All groups)"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeAssignment(a.id)}
                    className="text-red-700 p-1 cursor-pointer"
                    aria-label="Remove assignment"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            <form onSubmit={addAssignment} className="pt-3 border-t border-border space-y-3">
              <Select
                label="Staff Account"
                value={asgUserId}
                onChange={(e) => setAsgUserId(e.target.value)}
                options={users.map((u) => ({ value: u.id, label: `${u.full_name} (${u.role})` }))}
              />
              <div className="grid grid-cols-2 gap-2">
                <Select
                  label="Programme"
                  value={asgProgId}
                  onChange={(e) => {
                    setAsgProgId(e.target.value);
                    setAsgGrpId("");
                  }}
                  options={programmes.map((p) => ({ value: p.id, label: p.name }))}
                />
                <Select
                  label="Group (Optional)"
                  value={asgGrpId}
                  onChange={(e) => setAsgGrpId(e.target.value)}
                  options={[
                    { value: "", label: "Entire Programme" },
                    ...groups.filter((g) => g.programme_id === asgProgId).map((g) => ({ value: g.id, label: g.name })),
                  ]}
                />
              </div>
              <Button type="submit" size="sm" disabled={saving}>
                Assign Staff Scope
              </Button>
            </form>
          </Card>
        </div>
      )}

      {/* Optional Future QR / RFID Hardware Interface */}
      <Card className="p-5">
        <h2 className="text-base font-bold text-main-text mb-2 flex items-center gap-2">
          <Cpu className="w-4 h-4 text-forest-green" />
          Optional External Device Interface (Future QR / RFID)
        </h2>
        <p className="text-xs text-secondary-text">
          Manual attendance is the primary operating method. No external QR or RFID hardware is currently active ({deviceTokens.length} configured device tokens). The authenticated interface contract at <code className="bg-surface-muted px-1 rounded">/api/care/integrations/device-checkin</code> accepts only opaque non-PII badge tokens and enforces duplicate check-in protection.
        </p>
      </Card>
    </div>
  );
}
