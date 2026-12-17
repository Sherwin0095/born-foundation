"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Plus,
  Search,
  Lock,
  Unlock,
  Send,
  Save,
  AlertCircle,
  Edit3,
  Check,
  X,
} from "lucide-react";
import {
  AttendanceStatusBadge,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  SessionStatusBadge,
} from "@/components/care/ui";
import { canTransitionSessionStatus, hasCarePermission } from "@/lib/care/rbac";
import type {
  AttendanceCorrection,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatsSummary,
  AttendanceStatus,
  CareGroup,
  CareHoliday,
  CareParticipant,
  CareProgramme,
  CareStaffUser,
  SessionType,
} from "@/lib/care/types";

const STATUS_OPTIONS: { value: AttendanceStatus; label: string; short: string }[] = [
  { value: "present", label: "Present", short: "P" },
  { value: "absent", label: "Absent", short: "A" },
  { value: "late", label: "Late", short: "L" },
  { value: "authorised_leave", label: "Authorised Leave", short: "AL" },
  { value: "excused", label: "Excused", short: "EX" },
  { value: "not_applicable", label: "Not Applicable", short: "N/A" },
  { value: "unmarked", label: "Unmarked", short: "—" },
];

const SESSION_TYPES: { value: SessionType; label: string }[] = [
  { value: "daily_attendance", label: "Daily Attendance" },
  { value: "morning_session", label: "Morning Session" },
  { value: "afternoon_session", label: "Afternoon Session" },
  { value: "educational_programme", label: "Educational Programme" },
  { value: "workshop", label: "Workshop" },
  { value: "community_activity", label: "Community Activity" },
  { value: "special_event", label: "Special Event" },
  { value: "other", label: "Other Approved Session" },
];

interface DraftRow {
  status: AttendanceStatus;
  check_in_time: string;
  check_out_time: string;
  reason: string;
}

export function AttendanceClient({
  user,
  today,
  programmes,
  groups,
  initialSessions,
  initialCorrections,
  initialSessionId,
  initialTab,
}: {
  user: CareStaffUser;
  today: string;
  programmes: CareProgramme[];
  groups: CareGroup[];
  initialSessions: AttendanceSession[];
  initialCorrections: AttendanceCorrection[];
  initialSessionId: string | null;
  initialTab: "marking" | "corrections";
}) {
  const [tab, setTab] = useState<"marking" | "corrections">(initialTab);
  const [sessions, setSessions] = useState<AttendanceSession[]>(initialSessions);
  const [corrections, setCorrections] = useState<AttendanceCorrection[]>(initialCorrections);
  const [selectedSessionId, setSelectedSessionId] = useState<string>(initialSessionId || "");
  const [sessionDetail, setSessionDetail] = useState<{
    session: AttendanceSession;
    participants: CareParticipant[];
    records: AttendanceRecord[];
    holidays: CareHoliday[];
    summary: AttendanceStatsSummary;
  } | null>(null);

  const [drafts, setDrafts] = useState<Record<string, DraftRow>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<AttendanceStatus>("present");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterDate, setFilterDate] = useState("");
  const [filterProg, setFilterProg] = useState("");
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Confirm Mark All Present Modal
  const [confirmAllModal, setConfirmAllModal] = useState(false);

  // Create Session Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState<SessionType>("daily_attendance");
  const [newProgId, setNewProgId] = useState(programmes[0]?.id || "");
  const [newGroupId, setNewGroupId] = useState("");
  const [newDate, setNewDate] = useState(today);
  const [newStartTime, setNewStartTime] = useState("");
  const [newEndTime, setNewEndTime] = useState("");
  const [newTimeTracking, setNewTimeTracking] = useState(false);
  const [newEventRef, setNewEventRef] = useState("");
  const [newEventTitle, setNewEventTitle] = useState("");

  // Correction Modal
  const [correctionTarget, setCorrectionTarget] = useState<CareParticipant | null>(null);
  const [corrStatus, setCorrStatus] = useState<AttendanceStatus>("present");
  const [corrCheckIn, setCorrCheckIn] = useState("");
  const [corrCheckOut, setCorrCheckOut] = useState("");
  const [corrReason, setCorrReason] = useState("");

  // Reopen Modal
  const [showReopenModal, setShowReopenModal] = useState(false);
  const [reopenReason, setReopenReason] = useState("");

  async function loadSession(id: string) {
    if (!id) {
      setSessionDetail(null);
      return;
    }
    setLoadingDetail(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/care/sessions/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setSessionDetail(data);
        const map: Record<string, DraftRow> = {};
        for (const r of data.records as AttendanceRecord[]) {
          map[r.participant_id] = {
            status: r.status,
            check_in_time: r.check_in_time || "",
            check_out_time: r.check_out_time || "",
            reason: r.reason || "",
          };
        }
        setDrafts(map);
        setSelectedIds(new Set());
      }
    } finally {
      setLoadingDetail(false);
    }
  }

  useEffect(() => {
    if (!selectedSessionId) return;
    let cancelled = false;
    fetch(`/api/care/sessions/${encodeURIComponent(selectedSessionId)}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setSessionDetail(data);
        const map: Record<string, DraftRow> = {};
        for (const r of data.records as AttendanceRecord[]) {
          map[r.participant_id] = {
            status: r.status,
            check_in_time: r.check_in_time || "",
            check_out_time: r.check_out_time || "",
            reason: r.reason || "",
          };
        }
        setDrafts(map);
        setSelectedIds(new Set());
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedSessionId]);

  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      if (filterDate && s.session_date !== filterDate) return false;
      if (filterProg && s.programme_id !== filterProg) return false;
      return true;
    });
  }, [sessions, filterDate, filterProg]);

  const visibleParticipants = useMemo(() => {
    if (!sessionDetail) return [];
    const q = searchQuery.trim().toLowerCase();
    return sessionDetail.participants.filter(
      (p) =>
        !q ||
        p.full_name.toLowerCase().includes(q) ||
        p.participant_code.toLowerCase().includes(q)
    );
  }, [sessionDetail, searchQuery]);

  const activeSession = sessionDetail?.session || null;
  const isLocked =
    !activeSession ||
    activeSession.status === "finalised" ||
    ((activeSession.status === "submitted" || activeSession.status === "reviewed") &&
      !hasCarePermission(user.role, "review_attendance"));

  function updateDraft(participantId: string, patch: Partial<DraftRow>) {
    setDrafts((prev) => ({
      ...prev,
      [participantId]: {
        ...(prev[participantId] || { status: "unmarked", check_in_time: "", check_out_time: "", reason: "" }),
        ...patch,
      },
    }));
  }

  function applyBulkToSelected() {
    if (selectedIds.size === 0) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const id of selectedIds) {
        next[id] = {
          ...(next[id] || { status: "unmarked", check_in_time: "", check_out_time: "", reason: "" }),
          status: bulkStatus,
        };
      }
      return next;
    });
    setFeedback({ type: "success", text: `Updated ${selectedIds.size} selected rows to '${bulkStatus}'. Save changes to persist.` });
  }

  function applyAllPresent() {
    if (!sessionDetail) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const p of visibleParticipants) {
        next[p.id] = {
          ...(next[p.id] || { status: "unmarked", check_in_time: "", check_out_time: "", reason: "" }),
          status: "present",
        };
      }
      return next;
    });
    setConfirmAllModal(false);
    setFeedback({ type: "success", text: `Marked ${visibleParticipants.length} visible participants as Present. Save changes to persist.` });
  }

  async function handleSaveAttendance() {
    if (!activeSession) return;
    setSaving(true);
    setFeedback(null);
    try {
      const entries = Object.entries(drafts).map(([participant_id, row]) => ({
        participant_id,
        status: row.status,
        check_in_time: row.check_in_time || null,
        check_out_time: row.check_out_time || null,
        reason: row.reason || null,
        recording_method: "manual" as const,
      }));
      const res = await fetch(`/api/care/sessions/${encodeURIComponent(activeSession.id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedVersion: activeSession.version,
          entries,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: json.error || "Unable to save attendance." });
        return;
      }
      await loadSession(activeSession.id);
      setSessions((prev) => prev.map((s) => (s.id === json.session.id ? json.session : s)));
      setFeedback({ type: "success", text: `Saved ${json.savedCount} attendance records.` });
    } finally {
      setSaving(false);
    }
  }

  async function handleWorkflowTransition(targetStatus: AttendanceSession["status"], reason?: string) {
    if (!activeSession) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/care/sessions/${encodeURIComponent(activeSession.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetStatus, reason }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: json.error || "Failed to update session workflow." });
        return;
      }
      setSessions((prev) => prev.map((s) => (s.id === json.session.id ? json.session : s)));
      setShowReopenModal(false);
      setReopenReason("");
      await loadSession(activeSession.id);
      setFeedback({ type: "success", text: `Session status updated to '${targetStatus}'.` });
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/care/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle,
          session_type: newType,
          programme_id: newProgId,
          group_id: newGroupId || null,
          session_date: newDate,
          scheduled_start_time: newStartTime || null,
          scheduled_end_time: newEndTime || null,
          requires_time_tracking: newTimeTracking,
          status: "open",
          event_reference_id: newEventRef || null,
          event_title: newEventTitle || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: json.error || "Failed to create session." });
        return;
      }
      setSessions((prev) => [json.session, ...prev]);
      setSelectedSessionId(json.session.id);
      setShowCreateModal(false);
      setNewTitle("");
      setFeedback({ type: "success", text: `Created session ${json.session.session_code}.` });
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!activeSession || !correctionTarget) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/care/corrections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: activeSession.id,
          participant_id: correctionTarget.id,
          new_status: corrStatus,
          new_check_in: corrCheckIn || null,
          new_check_out: corrCheckOut || null,
          reason: corrReason,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: json.error || "Failed to submit correction." });
        return;
      }
      setCorrections((prev) => [json.correction, ...prev]);
      setCorrectionTarget(null);
      setCorrReason("");
      await loadSession(activeSession.id);
      setFeedback({
        type: "success",
        text:
          json.correction.correction_status === "applied"
            ? "Correction applied and logged in audit history."
            : "Correction request submitted for coordinator review.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleReviewCorrection(id: string, decision: "approve" | "reject") {
    const res = await fetch(`/api/care/corrections/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ decision }),
    });
    const json = await res.json();
    if (res.ok) {
      setCorrections((prev) => prev.map((c) => (c.id === id ? json.correction : c)));
      if (selectedSessionId) loadSession(selectedSessionId);
      setFeedback({ type: "success", text: `Correction ${decision}d.` });
    } else {
      setFeedback({ type: "error", text: json.error || "Failed to process correction." });
    }
  }

  const progById = new Map(programmes.map((p) => [p.id, p]));
  const modalGroups = groups.filter((g) => g.programme_id === newProgId);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-main-text">Daily Attendance & Sessions</h1>
          <p className="text-xs sm:text-sm text-secondary-text mt-1">
            Mark attendance, review submissions, finalise registers, and process audited corrections.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={tab === "marking" ? "primary" : "outline"}
            size="sm"
            onClick={() => setTab("marking")}
          >
            Attendance Register
          </Button>
          <Button
            variant={tab === "corrections" ? "primary" : "outline"}
            size="sm"
            onClick={() => setTab("corrections")}
          >
            Corrections ({corrections.filter((c) => c.correction_status === "pending_review").length} Pending)
          </Button>
          {hasCarePermission(user.role, "create_sessions") && (
            <Button
              variant="gold"
              size="sm"
              onClick={() => {
                const p = programmes[0];
                if (p) {
                  setNewProgId(p.id);
                  setNewTimeTracking(p.requires_check_in_out);
                  setNewStartTime(p.default_start_time || "");
                  setNewEndTime(p.default_end_time || "");
                }
                setShowCreateModal(true);
              }}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              New Session
            </Button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 ${
            feedback.type === "error"
              ? "bg-red-50 border-red-200 text-red-900"
              : "bg-emerald-50 border-emerald-200 text-emerald-900"
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === "error" ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {tab === "corrections" ? (
        <Card className="p-5">
          <h2 className="text-base font-bold text-main-text mb-4">Attendance Correction Requests & History</h2>
          {corrections.length === 0 ? (
            <EmptyState
              title="No attendance corrections logged"
              description="Correction requests on submitted or finalised sessions will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-left">
                <thead>
                  <tr className="border-b border-border text-secondary-text">
                    <th className="py-2 pr-3 font-semibold">Date</th>
                    <th className="py-2 pr-3 font-semibold">Change</th>
                    <th className="py-2 pr-3 font-semibold">Reason</th>
                    <th className="py-2 pr-3 font-semibold">Status</th>
                    <th className="py-2 font-semibold text-right">Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {corrections.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{c.created_at.slice(0, 10)}</td>
                      <td className="py-2.5 pr-3">
                        <span className="font-medium">{c.previous_status}</span> →{" "}
                        <span className="font-bold text-forest-green">{c.new_status}</span>
                      </td>
                      <td className="py-2.5 pr-3">{c.reason}</td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          variant={
                            c.correction_status === "applied" || c.correction_status === "approved"
                              ? "success"
                              : c.correction_status === "rejected"
                              ? "danger"
                              : "warning"
                          }
                        >
                          {c.correction_status.replace(/_/g, " ")}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        {c.correction_status === "pending_review" &&
                          hasCarePermission(user.role, "approve_correction") && (
                            <div className="inline-flex gap-1.5">
                              <Button size="sm" onClick={() => handleReviewCorrection(c.id, "approve")}>
                                <Check className="w-3.5 h-3.5" />
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => handleReviewCorrection(c.id, "reject")}
                              >
                                Reject
                              </Button>
                            </div>
                          )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <>
          {/* Session selector */}
          <Card className="p-4">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <Input
                label="Filter Date"
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
              />
              <Select
                label="Filter Programme"
                value={filterProg}
                onChange={(e) => setFilterProg(e.target.value)}
                options={[
                  { value: "", label: "All Authorised Programmes" },
                  ...programmes.map((p) => ({ value: p.id, label: p.name })),
                ]}
              />
              <div className="sm:col-span-2">
                <Select
                  label="Select Attendance Session"
                  value={selectedSessionId}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  options={
                    filteredSessions.length === 0
                      ? [{ value: "", label: "No sessions match current filters" }]
                      : filteredSessions.map((s) => ({
                          value: s.id,
                          label: `${s.session_date} | ${s.title} (${s.status.toUpperCase()})`,
                        }))
                  }
                />
              </div>
            </div>
          </Card>

          {loadingDetail ? (
            <Card className="p-8 text-center text-sm text-secondary-text">Loading attendance session...</Card>
          ) : !sessionDetail ? (
            <EmptyState
              title="No attendance session selected"
              description="Create a new session or adjust your filters to load an existing attendance register."
            />
          ) : (
            <Card className="p-4 sm:p-6 space-y-5">
              {/* Session Header & Workflow Bar */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-border">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <Badge variant="default">{sessionDetail.session.session_code}</Badge>
                    <SessionStatusBadge status={sessionDetail.session.status} />
                    <Badge variant="neutral">
                      {progById.get(sessionDetail.session.programme_id)?.name || "Programme"}
                    </Badge>
                    {sessionDetail.session.requires_time_tracking && (
                      <Badge variant="info">Check-in / Check-out Enabled</Badge>
                    )}
                  </div>
                  <h2 className="text-lg font-bold text-main-text">{sessionDetail.session.title}</h2>
                  <p className="text-xs text-secondary-text">
                    Date: {sessionDetail.session.session_date} (IST)
                    {sessionDetail.session.scheduled_start_time &&
                      ` • Window: ${sessionDetail.session.scheduled_start_time}–${sessionDetail.session.scheduled_end_time || "—"}`}
                    {` • Present ${sessionDetail.summary.presentCount} | Late ${sessionDetail.summary.lateCount} | Absent ${sessionDetail.summary.absentCount} | Unmarked ${sessionDetail.summary.unmarkedCount}`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isLocked && hasCarePermission(user.role, "mark_attendance") && (
                    <Button onClick={handleSaveAttendance} disabled={saving} size="sm">
                      <Save className="w-4 h-4" />
                      {saving ? "Saving..." : "Save Attendance"}
                    </Button>
                  )}

                  {canTransitionSessionStatus(user.role, sessionDetail.session.status, "submitted") && (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={saving}
                      onClick={() => handleWorkflowTransition("submitted")}
                    >
                      <Send className="w-4 h-4" />
                      Submit Session
                    </Button>
                  )}

                  {canTransitionSessionStatus(user.role, sessionDetail.session.status, "reviewed") && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={saving}
                      onClick={() => handleWorkflowTransition("reviewed")}
                    >
                      Mark Reviewed
                    </Button>
                  )}

                  {canTransitionSessionStatus(user.role, sessionDetail.session.status, "finalised") && (
                    <Button
                      variant="gold"
                      size="sm"
                      disabled={saving}
                      onClick={() => handleWorkflowTransition("finalised")}
                    >
                      <Lock className="w-4 h-4" />
                      Finalise Register
                    </Button>
                  )}

                  {sessionDetail.session.status === "finalised" &&
                    hasCarePermission(user.role, "reopen_attendance") && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setShowReopenModal(true)}
                      >
                        <Unlock className="w-4 h-4" />
                        Reopen Session
                      </Button>
                    )}
                </div>
              </div>

              {sessionDetail.holidays.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950">
                  <strong>Holiday Notice:</strong> {sessionDetail.holidays.map((h) => h.title).join(", ")} is marked as a non-working day on {sessionDetail.session.session_date}.
                </div>
              )}

              {sessionDetail.session.status === "finalised" && (
                <div className="p-3 rounded-lg bg-soft-sage/50 border border-soft-sage-dark text-xs text-forest-green-dark">
                  This attendance register is <strong>Finalised</strong> and locked against ordinary edits. Use the <strong>Correct</strong> button next to any row to record an audited correction with a reason.
                </div>
              )}

              {/* Search & Bulk Marking Toolbar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-secondary-text absolute left-3 top-3" aria-hidden="true" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by name or ID..."
                    className="w-full min-h-10 pl-9 pr-3 py-2 rounded-lg border border-border text-sm bg-white"
                  />
                </div>

                {!isLocked && hasCarePermission(user.role, "mark_attendance") && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Bulk status selection"
                      value={bulkStatus}
                      onChange={(e) => setBulkStatus(e.target.value as AttendanceStatus)}
                      className="min-h-9 px-2.5 py-1.5 rounded-lg border border-border text-xs bg-white"
                    >
                      {STATUS_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={selectedIds.size === 0}
                      onClick={applyBulkToSelected}
                    >
                      Mark Selected ({selectedIds.size})
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={visibleParticipants.length === 0}
                      onClick={() => setConfirmAllModal(true)}
                    >
                      Mark All Present
                    </Button>
                  </div>
                )}
              </div>

              {/* Participant List */}
              {visibleParticipants.length === 0 ? (
                <EmptyState
                  title="No eligible participants found"
                  description="Check programme/group assignment or joining dates for this session date."
                />
              ) : (
                <div className="space-y-2.5">
                  {visibleParticipants.map((p) => {
                    const row = drafts[p.id] || {
                      status: "unmarked" as AttendanceStatus,
                      check_in_time: "",
                      check_out_time: "",
                      reason: "",
                    };
                    const checked = selectedIds.has(p.id);
                    return (
                      <div
                        key={p.id}
                        className="border border-border rounded-xl p-3 sm:p-4 bg-surface-muted/40 flex flex-col gap-3"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start sm:items-center gap-3">
                            {!isLocked && (
                              <input
                                type="checkbox"
                                checked={checked}
                                aria-label={`Select ${p.full_name}`}
                                onChange={(e) => {
                                  const next = new Set(selectedIds);
                                  if (e.target.checked) next.add(p.id);
                                  else next.delete(p.id);
                                  setSelectedIds(next);
                                }}
                                className="w-4 h-4 mt-1 sm:mt-0 accent-forest-green cursor-pointer"
                              />
                            )}
                            <div>
                              <p className="font-semibold text-sm text-main-text">{p.full_name}</p>
                              <p className="text-xs text-secondary-text">
                                {p.participant_code}
                                {p.age_years !== null && p.age_years !== undefined ? ` • Age ${p.age_years}` : ""}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {isLocked ? (
                              <>
                                <AttendanceStatusBadge status={row.status} />
                                {hasCarePermission(user.role, "request_correction") && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      setCorrectionTarget(p);
                                      setCorrStatus(row.status);
                                      setCorrCheckIn(row.check_in_time);
                                      setCorrCheckOut(row.check_out_time);
                                      setCorrReason("");
                                    }}
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    Correct
                                  </Button>
                                )}
                              </>
                            ) : (
                              STATUS_OPTIONS.map((opt) => {
                                const active = row.status === opt.value;
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => updateDraft(p.id, { status: opt.value })}
                                    className={`min-h-9 px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                      active
                                        ? opt.value === "present"
                                          ? "bg-forest-green text-white border-forest-green"
                                          : opt.value === "absent"
                                          ? "bg-red-700 text-white border-red-700"
                                          : opt.value === "late"
                                          ? "bg-amber-600 text-white border-amber-600"
                                          : "bg-forest-green-deep text-white border-forest-green-deep"
                                        : "bg-white text-main-text border-border hover:bg-surface-muted"
                                    }`}
                                  >
                                    <span className="sm:hidden">{opt.short}</span>
                                    <span className="hidden sm:inline">{opt.label}</span>
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {sessionDetail.session.requires_time_tracking && (
                            <>
                              <input
                                type="time"
                                aria-label={`Check-in time for ${p.full_name}`}
                                disabled={isLocked}
                                value={row.check_in_time}
                                onChange={(e) => updateDraft(p.id, { check_in_time: e.target.value })}
                                className="min-h-9 px-2.5 py-1 rounded-lg border border-border text-xs bg-white disabled:bg-surface-muted"
                              />
                              <input
                                type="time"
                                aria-label={`Check-out time for ${p.full_name}`}
                                disabled={isLocked}
                                value={row.check_out_time}
                                onChange={(e) => updateDraft(p.id, { check_out_time: e.target.value })}
                                className="min-h-9 px-2.5 py-1 rounded-lg border border-border text-xs bg-white disabled:bg-surface-muted"
                              />
                            </>
                          )}
                          <input
                            type="text"
                            aria-label={`Reason or note for ${p.full_name}`}
                            disabled={isLocked}
                            value={row.reason}
                            onChange={(e) => updateDraft(p.id, { reason: e.target.value })}
                            placeholder="Optional note or reason..."
                            className={`min-h-9 px-2.5 py-1 rounded-lg border border-border text-xs bg-white disabled:bg-surface-muted ${
                              sessionDetail.session.requires_time_tracking ? "" : "sm:col-span-3"
                            }`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          )}
        </>
      )}

      {/* Confirmation Modal: Mark All Present */}
      {confirmAllModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-main-text">Mark All Visible Present?</h3>
            <p className="text-sm text-secondary-text">
              This will set {visibleParticipants.length} visible participants in this register to{" "}
              <strong>Present</strong>. You can still adjust individual exceptions before saving.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setConfirmAllModal(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={applyAllPresent}>
                Confirm Mark All Present
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Create Session Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-bold text-main-text mb-4">Create Attendance Session</h3>
            <form onSubmit={handleCreateSession} className="space-y-4">
              <Input
                label="Session Title"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Primary Batch A — Morning Class"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Select
                  label="Session Type"
                  value={newType}
                  onChange={(e) => setNewType(e.target.value as SessionType)}
                  options={SESSION_TYPES}
                />
                <Input
                  label="Session Date (IST)"
                  type="date"
                  required
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Select
                  label="Programme"
                  value={newProgId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setNewProgId(pid);
                    setNewGroupId("");
                    const p = programmes.find((x) => x.id === pid);
                    if (p) {
                      setNewTimeTracking(p.requires_check_in_out);
                      setNewStartTime(p.default_start_time || "");
                      setNewEndTime(p.default_end_time || "");
                    }
                  }}
                  options={programmes.map((p) => ({ value: p.id, label: p.name }))}
                />
                <Select
                  label="Group / Batch (Optional)"
                  value={newGroupId}
                  onChange={(e) => setNewGroupId(e.target.value)}
                  options={[
                    { value: "", label: "All Groups in Programme" },
                    ...modalGroups.map((g) => ({ value: g.id, label: g.name })),
                  ]}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Start Time (Optional)"
                  type="time"
                  value={newStartTime}
                  onChange={(e) => setNewStartTime(e.target.value)}
                />
                <Input
                  label="End Time (Optional)"
                  type="time"
                  value={newEndTime}
                  onChange={(e) => setNewEndTime(e.target.value)}
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-main-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={newTimeTracking}
                  onChange={(e) => setNewTimeTracking(e.target.checked)}
                  className="accent-forest-green"
                />
                Require individual check-in / check-out times for this session
              </label>

              {newType === "special_event" && (
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border">
                  <Input
                    label="Event Reference ID (Optional)"
                    value={newEventRef}
                    onChange={(e) => setNewEventRef(e.target.value)}
                    placeholder="EVT-2026-001"
                  />
                  <Input
                    label="Linked Event Title"
                    value={newEventTitle}
                    onChange={(e) => setNewEventTitle(e.target.value)}
                    placeholder="Community Health Day"
                  />
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowCreateModal(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={saving}>
                  Create Session
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Controlled Correction Modal */}
      {correctionTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="max-w-md w-full p-6">
            <h3 className="text-lg font-bold text-main-text mb-1">Attendance Correction</h3>
            <p className="text-xs text-secondary-text mb-4">
              {correctionTarget.full_name} ({correctionTarget.participant_code})
            </p>
            <form onSubmit={handleSubmitCorrection} className="space-y-4">
              <Select
                label="Corrected Status"
                value={corrStatus}
                onChange={(e) => setCorrStatus(e.target.value as AttendanceStatus)}
                options={STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              />
              {sessionDetail?.session.requires_time_tracking && (
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    label="Check-in Time"
                    type="time"
                    value={corrCheckIn}
                    onChange={(e) => setCorrCheckIn(e.target.value)}
                  />
                  <Input
                    label="Check-out Time"
                    type="time"
                    value={corrCheckOut}
                    onChange={(e) => setCorrCheckOut(e.target.value)}
                  />
                </div>
              )}
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-main-text">
                  Correction Reason <span className="text-red-700">*</span>
                </label>
                <textarea
                  required
                  minLength={5}
                  value={corrReason}
                  onChange={(e) => setCorrReason(e.target.value)}
                  rows={3}
                  placeholder="State why this attendance record is being corrected..."
                  className="w-full px-3 py-2 rounded-lg border border-border text-sm bg-white"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setCorrectionTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={saving}>
                  {hasCarePermission(user.role, "approve_correction")
                    ? "Apply Correction"
                    : "Submit Request"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Reopen Finalised Session Modal */}
      {showReopenModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="max-w-md w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-main-text">Reopen Finalised Session?</h3>
            <p className="text-xs text-secondary-text">
              Reopening returns the register to Open status and logs the actor and reason in audit history.
            </p>
            <textarea
              required
              minLength={5}
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              rows={3}
              placeholder="Mandatory reason for reopening..."
              className="w-full px-3 py-2 rounded-lg border border-border text-sm bg-white"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setShowReopenModal(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={reopenReason.trim().length < 5 || saving}
                onClick={() => handleWorkflowTransition("open", reopenReason)}
              >
                Reopen Register
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
