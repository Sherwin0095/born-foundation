"use client";

import React, { useMemo, useState } from "react";
import { Badge, Card, EmptyState, Select } from "@/components/care/ui";
import { formatKolkataTimestamp } from "@/lib/care/timezone";
import type { AuditEvent } from "@/lib/care/types";

export function AuditClient({ initialEvents }: { initialEvents: AuditEvent[] }) {
  const [events] = useState<AuditEvent[]>(initialEvents);
  const [entityFilter, setEntityFilter] = useState("all");

  const entityTypes = useMemo(() => {
    const set = new Set(events.map((e) => e.entity_type));
    return Array.from(set).sort();
  }, [events]);

  const filtered = useMemo(() => {
    if (entityFilter === "all") return events;
    return events.filter((e) => e.entity_type === entityFilter);
  }, [events, entityFilter]);

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-main-text">Protected Audit History</h1>
          <p className="text-xs sm:text-sm text-secondary-text mt-1">
            Append-only log of attendance, corrections, archiving, permission updates, and report exports. Records cannot be altered or deleted.
          </p>
        </div>
        <div className="w-full sm:w-56">
          <Select
            label="Filter Entity"
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            options={[
              { value: "all", label: "All Entities" },
              ...entityTypes.map((t) => ({ value: t, label: t.replace(/_/g, " ") })),
            ]}
          />
        </div>
      </div>

      <Card className="p-4 sm:p-5">
        {filtered.length === 0 ? (
          <EmptyState title="No audit events found" description="Operational actions will appear here automatically." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-border text-secondary-text">
                  <th className="py-2 pr-3 font-semibold">Timestamp (IST)</th>
                  <th className="py-2 pr-3 font-semibold">Actor</th>
                  <th className="py-2 pr-3 font-semibold">Action</th>
                  <th className="py-2 pr-3 font-semibold">Entity</th>
                  <th className="py-2 font-semibold">Details / Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {filtered.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2.5 pr-3 whitespace-nowrap">{formatKolkataTimestamp(ev.created_at)}</td>
                    <td className="py-2.5 pr-3">
                      <span className="font-medium text-main-text">{ev.actor_email || "System"}</span>
                      {ev.actor_role && (
                        <span className="block text-[11px] text-secondary-text">{ev.actor_role}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge variant="default">{ev.action}</Badge>
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[11px]">
                      {ev.entity_type}:{ev.entity_id}
                    </td>
                    <td className="py-2.5 max-w-md break-words">
                      {ev.reason && <p className="font-medium text-main-text">{ev.reason}</p>}
                      {ev.new_value && (
                        <p className="text-[11px] text-secondary-text font-mono truncate">{ev.new_value}</p>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
