"use client";

import React, { useMemo, useState } from "react";
import {
  UserPlus,
  Search,
  Download,
  Upload,
  Archive,
  RotateCcw,
  Edit2,
  Camera,
  AlertTriangle,
  CheckCircle2,
  X,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, Select } from "@/components/care/ui";
import { hasCarePermission } from "@/lib/care/rbac";
import { calculateAgeYears } from "@/lib/care/timezone";
import type {
  CareGroup,
  CareParticipant,
  CareProgramme,
  CareStaffUser,
  ParticipantType,
} from "@/lib/care/types";

const TYPE_LABELS: Record<ParticipantType, string> = {
  beneficiary: "Child / Beneficiary",
  women_participant: "Women Development",
  staff: "Staff",
  volunteer: "Volunteer",
};

export function BeneficiariesClient({
  user,
  today,
  initialParticipants,
  programmes,
  groups,
  allowRealBeneficiaryEntry,
}: {
  user: CareStaffUser;
  today: string;
  initialParticipants: CareParticipant[];
  programmes: CareProgramme[];
  groups: CareGroup[];
  allowRealBeneficiaryEntry: boolean;
}) {
  const [participants, setParticipants] = useState<CareParticipant[]>(initialParticipants);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [progFilter, setProgFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("active");
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Add / Edit Modal
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formType, setFormType] = useState<ParticipantType>("beneficiary");
  const [formName, setFormName] = useState("");
  const [formDob, setFormDob] = useState("");
  const [formGender, setFormGender] = useState("");
  const [formJoining, setFormJoining] = useState(today);
  const [formProgId, setFormProgId] = useState(programmes[0]?.id || "");
  const [formGroupId, setFormGroupId] = useState("");
  const [formGuardianRef, setFormGuardianRef] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formSynthetic, setFormSynthetic] = useState(!allowRealBeneficiaryEntry);
  const [duplicateWarning, setDuplicateWarning] = useState<CareParticipant[] | null>(null);
  const [saving, setSaving] = useState(false);

  // Import Modal
  const [showImport, setShowImport] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importSynthetic, setImportSynthetic] = useState(!allowRealBeneficiaryEntry);
  const [importResult, setImportResult] = useState<{
    importedCount: number;
    totalRowsProcessed: number;
    errors: { row: number; name: string; error: string }[];
  } | null>(null);

  const progById = useMemo(() => new Map(programmes.map((p) => [p.id, p])), [programmes]);
  const grpById = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return participants.filter((p) => {
      if (typeFilter !== "all" && p.participant_type !== typeFilter) return false;
      if (progFilter && p.primary_programme_id !== progFilter) return false;
      if (statusFilter !== "all" && p.enrolment_status !== statusFilter) return false;
      if (q && !p.full_name.toLowerCase().includes(q) && !p.participant_code.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [participants, search, typeFilter, progFilter, statusFilter]);

  async function reloadList() {
    const res = await fetch("/api/care/participants?status=all", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      setParticipants(json.participants);
    }
  }

  function openCreateModal() {
    setModalMode("create");
    setEditingId(null);
    setFormType("beneficiary");
    setFormName("");
    setFormDob("");
    setFormGender("");
    setFormJoining(today);
    setFormProgId(programmes[0]?.id || "");
    setFormGroupId("");
    setFormGuardianRef("");
    setFormNotes("");
    setFormSynthetic(!allowRealBeneficiaryEntry);
    setDuplicateWarning(null);
  }

  function openEditModal(p: CareParticipant) {
    setModalMode("edit");
    setEditingId(p.id);
    setFormType(p.participant_type);
    setFormName(p.full_name);
    setFormDob(p.date_of_birth || "");
    setFormGender(p.gender || "");
    setFormJoining(p.joining_date);
    setFormProgId(p.primary_programme_id);
    setFormGroupId(p.primary_group_id || "");
    setFormGuardianRef(p.guardian_contact_ref || "");
    setFormNotes(p.restricted_notes || "");
    setDuplicateWarning(null);
  }

  async function saveParticipant(confirmDuplicate = false) {
    setSaving(true);
    setFeedback(null);
    try {
      if (modalMode === "create") {
        const res = await fetch("/api/care/participants", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            participant_type: formType,
            full_name: formName,
            date_of_birth: formDob || null,
            gender: formGender || null,
            joining_date: formJoining,
            primary_programme_id: formProgId,
            primary_group_id: formGroupId || null,
            guardian_contact_ref: formGuardianRef || null,
            restricted_notes: formNotes || null,
            is_synthetic: formSynthetic,
            confirm_duplicate: confirmDuplicate,
          }),
        });
        const json = await res.json();
        if (res.status === 409 && json.code === "DUPLICATE_DETECTED") {
          setDuplicateWarning(json.duplicates);
          return;
        }
        if (!res.ok) {
          setFeedback({ type: "error", text: json.error || "Unable to register beneficiary." });
          return;
        }
        await reloadList();
        setModalMode(null);
        setFeedback({ type: "success", text: `Registered ${json.participant.participant_code}.` });
      } else if (modalMode === "edit" && editingId) {
        const res = await fetch(`/api/care/participants/${encodeURIComponent(editingId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update",
            full_name: formName,
            date_of_birth: formDob || null,
            gender: formGender || null,
            joining_date: formJoining,
            primary_programme_id: formProgId,
            primary_group_id: formGroupId || null,
            guardian_contact_ref: formGuardianRef || null,
            restricted_notes: formNotes || null,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          setFeedback({ type: "error", text: json.error || "Failed to update record." });
          return;
        }
        await reloadList();
        setModalMode(null);
        setFeedback({ type: "success", text: `Updated ${json.participant.participant_code}.` });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleArchiveRestore(p: CareParticipant, action: "archive" | "restore") {
    const reason =
      action === "archive"
        ? window.prompt(`Reason for archiving ${p.full_name} (${p.participant_code}):`, "Completed / inactive")
        : "Restored to active enrolment";
    if (reason === null) return;
    const res = await fetch(`/api/care/participants/${encodeURIComponent(p.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, reason }),
    });
    const json = await res.json();
    if (res.ok) {
      await reloadList();
      setFeedback({ type: "success", text: `${p.participant_code} ${action === "archive" ? "archived" : "restored"}.` });
    } else {
      setFeedback({ type: "error", text: json.error || "Operation failed." });
    }
  }

  async function handlePhotoUpload(participantId: string, file: File) {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/care/participants/${encodeURIComponent(participantId)}/photo`, {
      method: "POST",
      body: fd,
    });
    const json = await res.json();
    if (res.ok) {
      await reloadList();
      setFeedback({ type: "success", text: "Authorised photograph stored privately." });
    } else {
      setFeedback({ type: "error", text: json.error || "Photo upload failed." });
    }
  }

  async function handleBulkImport(e: React.FormEvent) {
    e.preventDefault();
    if (!importFile) return;
    setSaving(true);
    setImportResult(null);
    try {
      const fd = new FormData();
      fd.append("file", importFile);
      fd.append("is_synthetic", String(importSynthetic));
      const res = await fetch("/api/care/participants/import", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: json.error || "Import failed." });
        return;
      }
      setImportResult(json);
      await reloadList();
    } finally {
      setSaving(false);
    }
  }

  const canManage = hasCarePermission(user.role, "manage_beneficiaries");
  const canImport = hasCarePermission(user.role, "import_beneficiaries");
  const canArchive = hasCarePermission(user.role, "archive_beneficiaries");
  const modalGroups = groups.filter((g) => g.programme_id === formProgId);
  const liveAgePreview = calculateAgeYears(formDob);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-border p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-main-text">Beneficiary & Participant Registry</h1>
          <p className="text-xs sm:text-sm text-secondary-text mt-1">
            Register, search, archive, and import participants with duplicate checks and role-restricted notes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canImport && (
            <>
              <Button
                variant="outline"
                size="sm"
                type="button"
                onClick={() => window.location.assign("/api/care/participants/import")}
              >
                <Download className="w-4 h-4" />
                Import Template (.xlsx)
              </Button>
              <Button variant="outline" size="sm" onClick={() => setShowImport(true)}>
                <Upload className="w-4 h-4" />
                Bulk Excel Import
              </Button>
            </>
          )}
          {canManage && (
            <Button size="sm" onClick={openCreateModal}>
              <UserPlus className="w-4 h-4" />
              Add Beneficiary
            </Button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`p-3.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between ${
            feedback.type === "error"
              ? "bg-red-50 border-red-200 text-red-900"
              : "bg-emerald-50 border-emerald-200 text-emerald-900"
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div className="relative">
            <label className="block text-xs font-semibold text-main-text mb-1">Search Name / ID</label>
            <Search className="w-4 h-4 text-secondary-text absolute left-3 bottom-3" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or BF-..."
              className="w-full min-h-10 pl-9 pr-3 py-2 rounded-lg border border-border text-sm bg-white"
            />
          </div>
          <Select
            label="Category"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            options={[
              { value: "all", label: "All Categories" },
              { value: "beneficiary", label: "Children & Beneficiaries" },
              { value: "women_participant", label: "Women Development" },
              { value: "staff", label: "Staff" },
              { value: "volunteer", label: "Volunteers" },
            ]}
          />
          <Select
            label="Programme"
            value={progFilter}
            onChange={(e) => setProgFilter(e.target.value)}
            options={[
              { value: "", label: "All Programmes" },
              ...programmes.map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
          <Select
            label="Enrolment Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: "active", label: "Active Only" },
              { value: "archived", label: "Archived Only" },
              { value: "all", label: "All Statuses" },
            ]}
          />
        </div>
      </Card>

      {/* Registry Table */}
      <Card className="p-4 sm:p-5">
        {filtered.length === 0 ? (
          <EmptyState
            title="No matching participants found"
            description="Adjust your filters or add a synthetic participant record to begin."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead>
                <tr className="border-b border-border text-secondary-text">
                  <th className="py-2 pr-3 font-semibold">ID</th>
                  <th className="py-2 pr-3 font-semibold">Full Name</th>
                  <th className="py-2 pr-3 font-semibold">Category</th>
                  <th className="py-2 pr-3 font-semibold">Age</th>
                  <th className="py-2 pr-3 font-semibold">Programme & Group</th>
                  <th className="py-2 pr-3 font-semibold">Joined</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {filtered.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3 font-mono text-xs whitespace-nowrap">{p.participant_code}</td>
                    <td className="py-2.5 pr-3 font-medium text-main-text">
                      <div className="flex items-center gap-2">
                        {p.photo_storage_key && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`/api/care/participants/${encodeURIComponent(p.id)}/photo`}
                            alt=""
                            className="w-7 h-7 rounded-full object-cover border border-border"
                          />
                        )}
                        <div>
                          <span>{p.full_name}</span>
                          {p.is_synthetic && (
                            <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">
                              Synthetic
                            </span>
                          )}
                          {p.restricted_notes && (
                            <p className="text-[11px] text-secondary-text">{p.restricted_notes}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">{TYPE_LABELS[p.participant_type]}</td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      {p.age_years !== null && p.age_years !== undefined ? `${p.age_years} yrs` : "—"}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className="block font-medium">{progById.get(p.primary_programme_id)?.name || "—"}</span>
                      {p.primary_group_id && (
                        <span className="text-xs text-secondary-text">
                          {grpById.get(p.primary_group_id)?.name || ""}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">{p.joining_date}</td>
                    <td className="py-2.5 pr-3">
                      <Badge variant={p.enrolment_status === "active" ? "success" : "neutral"}>
                        {p.enrolment_status}
                      </Badge>
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap space-x-1">
                      {canManage && (
                        <>
                          <Button variant="ghost" size="sm" onClick={() => openEditModal(p)} title="Edit record">
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                          <label className="inline-flex items-center justify-center min-h-9 px-2.5 rounded-lg text-forest-green hover:bg-soft-sage/70 cursor-pointer" title="Upload authorised photo">
                            <Camera className="w-3.5 h-3.5" />
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) handlePhotoUpload(p.id, f);
                              }}
                            />
                          </label>
                        </>
                      )}
                      {canArchive &&
                        (p.enrolment_status === "archived" ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleArchiveRestore(p, "restore")}
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Restore
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleArchiveRestore(p, "archive")}
                            title="Archive record"
                          >
                            <Archive className="w-3.5 h-3.5 text-red-700" />
                          </Button>
                        ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Add / Edit Modal */}
      {modalMode && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto space-y-4">
            <h3 className="text-lg font-bold text-main-text">
              {modalMode === "create" ? "Register Beneficiary / Participant" : "Edit Participant Record"}
            </h3>

            {duplicateWarning && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700" />
                  Possible Duplicate Detected
                </p>
                <p>
                  Matching existing record: <strong>{duplicateWarning[0].full_name}</strong> (
                  {duplicateWarning[0].participant_code}). Confirm only if this is a distinct individual.
                </p>
                <Button size="sm" variant="gold" onClick={() => saveParticipant(true)} disabled={saving}>
                  Confirm & Save New Record
                </Button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveParticipant(false);
              }}
              className="space-y-3.5"
            >
              {modalMode === "create" && (
                <Select
                  label="Participant Category"
                  value={formType}
                  onChange={(e) => setFormType(e.target.value as ParticipantType)}
                  options={[
                    { value: "beneficiary", label: "Child / Beneficiary" },
                    { value: "women_participant", label: "Women Development Participant" },
                    { value: "staff", label: "Staff Member" },
                    { value: "volunteer", label: "Volunteer" },
                  ]}
                />
              )}

              <Input
                label="Full Name"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Full name"
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Input
                  label="Date of Birth (Optional)"
                  type="date"
                  value={formDob}
                  onChange={(e) => setFormDob(e.target.value)}
                  helperText={liveAgePreview !== null ? `Calculated age: ${liveAgePreview} years` : undefined}
                />
                <Input
                  label="Joining Date"
                  type="date"
                  required
                  value={formJoining}
                  onChange={(e) => setFormJoining(e.target.value)}
                />
                <Select
                  label="Gender (Optional)"
                  value={formGender}
                  onChange={(e) => setFormGender(e.target.value)}
                  options={[
                    { value: "", label: "Not specified" },
                    { value: "Female", label: "Female" },
                    { value: "Male", label: "Male" },
                    { value: "Other", label: "Other" },
                  ]}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Select
                  label="Primary Programme"
                  value={formProgId}
                  onChange={(e) => {
                    setFormProgId(e.target.value);
                    setFormGroupId("");
                  }}
                  options={programmes.map((p) => ({ value: p.id, label: p.name }))}
                />
                <Select
                  label="Group / Batch"
                  value={formGroupId}
                  onChange={(e) => setFormGroupId(e.target.value)}
                  options={[
                    { value: "", label: "Unassigned / All" },
                    ...modalGroups.map((g) => ({ value: g.id, label: g.name })),
                  ]}
                />
              </div>

              {hasCarePermission(user.role, "view_restricted_notes") && (
                <>
                  <Input
                    label="Guardian / Contact Reference (Minimal, Restricted)"
                    value={formGuardianRef}
                    onChange={(e) => setFormGuardianRef(e.target.value)}
                    placeholder="Optional internal reference only"
                  />
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-main-text">
                      Restricted Staff Notes
                    </label>
                    <textarea
                      value={formNotes}
                      onChange={(e) => setFormNotes(e.target.value)}
                      rows={2}
                      className="w-full px-3 py-2 rounded-lg border border-border text-sm bg-white"
                      placeholder="Visible only to Coordinators and Administrators"
                    />
                  </div>
                </>
              )}

              {modalMode === "create" && (
                <label className="flex items-center gap-2 text-xs text-main-text cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={formSynthetic}
                    onChange={(e) => setFormSynthetic(e.target.checked)}
                    className="accent-forest-green"
                  />
                  Mark as synthetic test record (required while safeguarding test mode is active)
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setModalMode(null)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? "Saving..." : modalMode === "create" ? "Register" : "Save Changes"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Bulk Excel Import Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <Card className="max-w-lg w-full p-6 space-y-4">
            <h3 className="text-lg font-bold text-main-text">Bulk Excel Import (.xlsx)</h3>
            <p className="text-xs text-secondary-text">
              Download the template first to view valid Programme and Group codes. Duplicate entries are automatically skipped.
            </p>
            <form onSubmit={handleBulkImport} className="space-y-4">
              <input
                type="file"
                accept=".xlsx"
                required
                onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-main-text file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-soft-sage file:text-forest-green file:font-semibold"
              />
              <label className="flex items-center gap-2 text-xs text-main-text cursor-pointer">
                <input
                  type="checkbox"
                  checked={importSynthetic}
                  onChange={(e) => setImportSynthetic(e.target.checked)}
                  className="accent-forest-green"
                />
                Import rows as synthetic test records
              </label>

              {importResult && (
                <div className="p-3 rounded-lg bg-surface-muted border border-border text-xs space-y-1.5">
                  <p className="font-semibold">
                    Processed {importResult.totalRowsProcessed} rows • Imported {importResult.importedCount}
                  </p>
                  {importResult.errors.length > 0 && (
                    <ul className="list-disc pl-4 text-red-700 space-y-0.5 max-h-32 overflow-y-auto">
                      {importResult.errors.map((err, i) => (
                        <li key={i}>
                          Row {err.row} ({err.name || "blank"}): {err.error}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowImport(false)}>
                  Close
                </Button>
                <Button type="submit" size="sm" disabled={!importFile || saving}>
                  {saving ? "Importing..." : "Validate & Import"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
