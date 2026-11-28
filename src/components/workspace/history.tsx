"use client";
import { Badge, Card, CardHeader, ModeBadge } from "@/components/ui";
import { useWS } from "./context";

export function HistoryPanel() {
  const { data } = useWS();
  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight">Povijest izvođenja</h2>
        <p className="mt-1 text-[13.5px] text-muted">Svako pokretanje faze sprema ulazni hash, provider, model, način rada (live / mock / demo), pokušaje, upozorenja i rezultat — rad se nastavlja bez ponavljanja cijelog procesa.</p>
      </div>
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead className="border-b border-line text-muted">
              <tr>
                {["Vrijeme", "Faza", "Status", "Način", "Provider · model", "Pokušaji", "Napomene"].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.runs.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-2.5 text-subtle">{new Date(r.startedAt).toLocaleString("hr-HR")}</td>
                  <td className="px-4 py-2.5">{data.stages.find((s) => s.key === r.stage)?.label}</td>
                  <td className="px-4 py-2.5"><Badge tone={r.status === "succeeded" ? "pass" : r.status === "failed" ? "fail" : "info"}>{r.status}</Badge></td>
                  <td className="px-4 py-2.5"><ModeBadge mode={r.mode} /></td>
                  <td className="px-4 py-2.5 text-muted">{r.provider}{r.model ? ` · ${r.model}` : ""}</td>
                  <td className="px-4 py-2.5">{r.attempts}</td>
                  <td className="max-w-md px-4 py-2.5 text-muted">{r.error ? <span className="text-fail">{r.error}</span> : r.warnings.length ? `${r.warnings.length} upozorenja` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card>
        <CardHeader title="Odobrenja i ručne odluke" />
        <div className="divide-y divide-line">
          {data.approvals.length === 0 && <div className="px-5 py-4 text-sm text-muted">Još nema odobrenja.</div>}
          {data.approvals.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-[12.5px]">
              <span className="flex items-center gap-2">
                <Badge tone={a.decision === "approved" ? "pass" : a.decision === "rejected" ? "fail" : "review"}>{a.decision}</Badge>
                {a.targetType} · <b>{a.reviewer}</b>{a.note ? ` — ${a.note}` : ""}
              </span>
              <span className="text-subtle">{new Date(a.createdAt).toLocaleString("hr-HR")}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
