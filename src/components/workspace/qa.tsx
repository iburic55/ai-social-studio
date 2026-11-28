"use client";
import { useMemo, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { api, Badge, Button, Card, CardHeader, Empty, Field, Input, Notice, QABadge, Select, Textarea, cx, useReviewer, useToast } from "@/components/ui";
import { useWS, type WS } from "./context";

type Check = WS["checks"][number];
const CAT: Record<string, string> = {
  product_accuracy: "Točnost proizvoda",
  declaration_accuracy: "Deklaracija",
  claims: "Tvrdnje",
  brand_consistency: "Brand consistency",
  spelling: "Pravopis",
  readability: "Čitljivost",
  contrast: "Kontrast",
  dimensions: "Dimenzije",
  safe_margins: "Safe margins",
  cta: "CTA",
  visual_quality: "Kvaliteta vizuala",
  approval: "Odobrenje",
};

export function QAPanel({ only }: { only?: "brand_consistency" }) {
  const { data } = useWS();
  const [status, setStatus] = useState<"all" | "PASS" | "FAIL" | "HUMAN_REVIEW">("all");
  const [cat, setCat] = useState("all");
  const checks = data.checks.filter((c) => (!only || c.category === only) && (status === "all" || c.status === status) && (cat === "all" || c.category === cat));
  const groups = useMemo(() => {
    const m = new Map<string, Check[]>();
    for (const c of checks) {
      const k = c.conceptId ?? "campaign";
      m.set(k, [...(m.get(k) ?? []), c]);
    }
    return m;
  }, [checks]);
  const scope = data.checks.filter((c) => !only || c.category === only);
  return (
    <div className="space-y-5">
      {!only && <GateCard />}
      {scope.length === 0 ? (
        <Empty title="Još nema rezultata provjere">Pokreni fazu. Automatske provjere koriste stvarni render svakog slajda (dimenzije, margine, kontrast piksela iza teksta) i službene podatke proizvoda.</Empty>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "FAIL", "HUMAN_REVIEW", "PASS"] as const).map((s) => (
              <button key={s} onClick={() => setStatus(s)} className={cx("rounded-md border px-2.5 py-1 text-[12px]", status === s ? "border-lime/40 bg-lime/10 text-lime" : "border-line-strong text-muted")}>
                {s === "all" ? "Sve" : s === "HUMAN_REVIEW" ? "Human review" : s} ({s === "all" ? scope.length : scope.filter((c) => c.status === s).length})
              </button>
            ))}
            {!only && (
              <Select value={cat} onChange={(e) => setCat(e.target.value)} className="ml-auto h-8 w-52 text-[12.5px]">
                <option value="all">Sve kategorije</option>
                {Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            )}
          </div>
          {[...groups.entries()].map(([k, list]) => {
            const concept = data.concepts.find((c) => c.id === k);
            return (
              <Card key={k}>
                <CardHeader title={concept ? `0${concept.order + 1} · ${concept.title}` : "Kampanja"} subtitle={`${list.length} provjera`} />
                <div className="divide-y divide-line">{list.map((c) => <CheckRow key={c.id} check={c} />)}</div>
              </Card>
            );
          })}
        </>
      )}
    </div>
  );
}

function CheckRow({ check }: { check: Check }) {
  const { data, reload } = useWS();
  const [open, setOpen] = useState(false);
  const [reviewer, setReviewer] = useReviewer();
  const [note, setNote] = useState("");
  const [st, setSt] = useState<"PASS" | "FAIL" | "HUMAN_REVIEW">("PASS");
  const toast = useToast();
  const slide = check.slideId ? data.slides.find((s) => s.id === check.slideId) : null;
  return (
    <div className="px-5 py-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className="w-28 shrink-0 pt-0.5"><QABadge status={check.status} /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[13.5px]">
            <span className="font-medium">{check.label}</span>
            <Badge>{CAT[check.category] ?? check.category}</Badge>
            <Badge tone={check.severity === "critical" ? "fail" : check.severity === "major" ? "review" : "muted"}>{check.severity}</Badge>
            {check.origin === "ai" && <Badge tone="info">AI pregled</Badge>}
            {slide && <span className="text-[11.5px] text-subtle">slajd {slide.order + 1} · {slide.format}</span>}
          </div>
          <div className="mt-1 text-[12.5px] leading-relaxed text-muted">{check.details}</div>
          {check.evidence.length > 0 && <div className="mt-1 text-[11.5px] text-subtle">Dokaz: {check.evidence.join(" · ")}</div>}
          {check.overriddenBy && (
            <div className="mt-1.5 rounded-md border border-line-strong bg-raised px-2.5 py-1.5 text-[12px]">
              Ručna odluka <b>{check.overriddenBy.reviewer}</b> ({new Date(check.overriddenBy.createdAt).toLocaleString("hr-HR")}): {check.overriddenBy.details}
            </div>
          )}
        </div>
        <Button size="sm" variant="ghost" onClick={() => setOpen(!open)}>Ručna provjera</Button>
      </div>
      {open && (
        <div className="mt-3 grid gap-2 rounded-lg border border-line bg-ink/40 p-3 md:grid-cols-[140px_180px_1fr_auto] md:items-end">
          <Field label="Odluka"><Select value={st} onChange={(e) => setSt(e.target.value as typeof st)}><option value="PASS">PASS</option><option value="FAIL">FAIL</option><option value="HUMAN_REVIEW">HUMAN REVIEW</option></Select></Field>
          <Field label="Recenzent"><Input value={reviewer} onChange={(e) => setReviewer(e.target.value)} /></Field>
          <Field label="Obrazloženje (obavezno)"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Što je provjereno i prema kojem izvoru" /></Field>
          <Button onClick={async () => {
            try { await api(`/api/checks/${check.id}/review`, { method: "POST", json: { status: st, reviewer, note } }); toast("Ručna odluka spremljena"); setOpen(false); reload(); } catch (e) { toast((e as Error).message, "err"); }
          }}>Spremi</Button>
        </div>
      )}
    </div>
  );
}

function GateCard() {
  const { data, reload } = useWS();
  const g = data.gate;
  const [reviewer, setReviewer] = useReviewer();
  const [role, setRole] = useState("");
  const [note, setNote] = useState("");
  const toast = useToast();
  const lastApproval = data.approvals.find((a) => a.targetType === "campaign");
  return (
    <Card className={cx(g.canPublish ? "border-pass/30" : "border-review/25")}>
      <div className="flex flex-col gap-4 p-5 lg:flex-row">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {g.canPublish ? <ShieldCheck className="size-5 text-pass" /> : <ShieldAlert className="size-5 text-review" />}
            <h3 className="font-display text-lg font-semibold">{g.canPublish ? "Svi uvjeti za objavu ispunjeni" : "Ready to Publish je blokiran"}</h3>
          </div>
          <p className="mt-1 text-[13px] text-muted">Blokiraju: FAIL (critical/major), neriješeni HUMAN REVIEW (critical/major), neodobreni koncepti, QA nakon izmjena, nedostatak završnog odobrenja i demo status.</p>
          {g.blockers.length > 0 && (
            <ul className="mt-3 max-h-56 space-y-1 overflow-auto text-[12.5px]">
              {g.blockers.map((b, i) => <li key={i} className="flex gap-2"><span className="text-review">●</span><span>{b}</span></li>)}
            </ul>
          )}
        </div>
        <div className="w-full space-y-2 lg:w-80">
          <div className="text-[12px] font-medium text-muted">Završno odobrenje kampanje</div>
          {lastApproval && <Notice tone={lastApproval.decision === "approved" ? "success" : "warn"}>{lastApproval.decision} · {lastApproval.reviewer}{lastApproval.role ? `, ${lastApproval.role}` : ""} · {new Date(lastApproval.createdAt).toLocaleString("hr-HR")}{lastApproval.note ? ` — ${lastApproval.note}` : ""}</Notice>}
          <Input placeholder="Ime odgovorne osobe" value={reviewer} onChange={(e) => setReviewer(e.target.value)} />
          <Input placeholder="Uloga (npr. Brand manager)" value={role} onChange={(e) => setRole(e.target.value)} />
          <Textarea className="min-h-14" placeholder="Napomena" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" onClick={async () => { try { await api(`/api/campaigns/${data.campaign.id}/approval`, { method: "POST", json: { decision: "approved", reviewer, role, note } }); toast("Odobrenje zabilježeno"); reload(); } catch (e) { toast((e as Error).message, "err"); } }}>Odobri kampanju</Button>
            <Button size="sm" variant="ghost" onClick={async () => { try { await api(`/api/campaigns/${data.campaign.id}/approval`, { method: "POST", json: { decision: "changes_requested", reviewer, role, note } }); toast("Zatražene izmjene"); reload(); } catch (e) { toast((e as Error).message, "err"); } }}>Zatraži izmjene</Button>
          </div>
          <Button
            variant="primary"
            className="w-full"
            disabled={!g.canPublish}
            title={g.canPublish ? "" : "Riješi blokade za aktivaciju"}
            onClick={async () => { try { await api(`/api/campaigns/${data.campaign.id}/status`, { method: "POST", json: { status: "ready_to_publish" } }); toast("Kampanja označena kao Ready to Publish"); reload(); } catch (e) { toast((e as Error).message, "err"); } }}
          >
            Označi „Ready to Publish”
          </Button>
        </div>
      </div>
    </Card>
  );
}
