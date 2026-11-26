"use client";
import { formatDateTime } from "@/lib/format";
import { Panel } from "@/components/ui";
import { usePart } from "./common";

interface Row {
  id: number;
  at: string;
  actor: string;
  action: string;
  entity: string | null;
  entityId: string | null;
  before: unknown;
  after: unknown;
  note: string | null;
}

const short = (v: unknown) => {
  if (v === null || v === undefined) return "";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 220 ? s.slice(0, 220) + " ..." : s;
};

export default function AuditTab({ version }: { version: number }) {
  const { data, error } = usePart<Row[]>("/api/admin?part=audit&limit=500", version);
  if (!data) return <p className="text-muted">{error ?? "Loading the audit log"}</p>;
  return (
    <Panel
      title="Audit log"
      action={
        <a href="/api/admin/export" className="rounded-md border border-rule px-3 py-1.5 text-sm hover:border-gold">
          Download everything (Excel)
        </a>
      }
    >
      <p className="mb-3 text-sm text-muted">Latest 500 entries. Nothing in this log can be edited or deleted from the website. The Excel download holds up to 5,000 entries.</p>
      <div className="max-h-[75vh] overflow-auto">
        <table className="grid-t">
          <thead>
            <tr>
              <th>Time</th>
              <th>By</th>
              <th>Action</th>
              <th>Record</th>
              <th>Before</th>
              <th>After</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.id}>
                <td className="num whitespace-nowrap">{formatDateTime(r.at)}</td>
                <td>{r.actor}</td>
                <td className="whitespace-nowrap">{r.action}</td>
                <td className="text-muted">{[r.entity, r.entityId].filter(Boolean).join(" ")}</td>
                <td className="max-w-72 text-xs break-all text-muted">{short(r.before)}</td>
                <td className="max-w-72 text-xs break-all">{short(r.after)}</td>
                <td className="text-xs">{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
