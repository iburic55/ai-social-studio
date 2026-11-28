"use client";
import { Download, FileArchive, FileJson, FileText, FileType2, ScrollText } from "lucide-react";
import { Badge, Card, CardHeader, Notice } from "@/components/ui";
import { slideSrc, useWS } from "./context";

const ITEMS = [
  { kind: "zip", label: "ZIP cijele kampanje", desc: "Svi slajdovi (PNG) po konceptu i formatu + captioni, promptovi, QA izvještaj, PDF i JSON.", icon: FileArchive },
  { kind: "pdf", label: "PDF campaign report", desc: "Brief, proizvodi i izvori, koncepti s minijaturama, captioni i QA status.", icon: FileType2 },
  { kind: "json", label: "JSON projekta", desc: "Kompletan, strojno čitljiv zapis projekta (bez internih putanja datoteka).", icon: FileJson },
  { kind: "captions", label: "Caption dokument", desc: "Captioni, hashtagovi, alt tekstovi i tekst po slajdu (Markdown).", icon: FileText },
  { kind: "prompts", label: "Prompt dokument", desc: "Svi korišteni promptovi s verzijom predloška, providerom i modelom.", icon: ScrollText },
  { kind: "qa", label: "QA izvještaj", desc: "Sve provjere sa statusom PASS / FAIL / HUMAN REVIEW i blokade objave.", icon: FileText },
];

export function ExportPanel() {
  const { data, renderKey } = useWS();
  const base = `/api/campaigns/${data.campaign.id}/export?kind=`;
  return (
    <div className="space-y-5">
      {!data.gate.canPublish && <Notice tone="warn">Izvoz je dostupan za pregled i predaju, ali kampanja <b>nije</b> spremna za objavu ({data.gate.blockers.length} blokada). Svaki izvoz nosi tu oznaku.</Notice>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {ITEMS.map((it) => (
          <a key={it.kind} href={base + it.kind} className="group rounded-xl border border-line bg-panel p-5 hover:border-lime/40 hover:bg-raised">
            <it.icon className="size-5 text-lime" />
            <div className="mt-3 flex items-center justify-between font-display font-semibold">
              {it.label} <Download className="size-4 text-subtle group-hover:text-lime" />
            </div>
            <p className="mt-1 text-[12.5px] text-muted">{it.desc}</p>
          </a>
        ))}
      </div>
      <Card>
        <CardHeader title="Pojedinačni slajdovi" subtitle="PNG (bez gubitaka) ili JPG (kvaliteta 92, 4:4:4)." />
        <div className="divide-y divide-line">
          {data.concepts.filter((c) => c.status !== "rejected").map((c) => (
            <div key={c.id} className="px-5 py-3">
              <div className="mb-2 text-[13px] font-medium">0{c.order + 1} · {c.title}</div>
              <div className="flex flex-wrap gap-2">
                {data.slides.filter((s) => s.conceptId === c.id).sort((a, b) => a.format.localeCompare(b.format) || a.order - b.order).map((s) => (
                  <span key={s.id} className="inline-flex items-center gap-1 rounded-lg border border-line-strong px-2 py-1 text-[12px]">
                    {s.format} {s.order + 1}
                    <a className="text-lime hover:underline" href={slideSrc(s.id, s.version, renderKey, "&format=png&download=1")}>PNG</a>
                    <a className="text-lime hover:underline" href={slideSrc(s.id, s.version, renderKey, "&format=jpg&download=1")}>JPG</a>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <CardHeader title="Povijest izvoza" subtitle="Faza Export sprema ZIP u storage; ostali izvozi bilježe se pri preuzimanju." />
        <div className="divide-y divide-line">
          {data.exports.length === 0 && <div className="px-5 py-4 text-sm text-muted">Još nema izvoza.</div>}
          {data.exports.slice(0, 30).map((e) => (
            <div key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-[12.5px]">
              <span className="flex items-center gap-2"><Badge>{e.kind}</Badge> {e.fileName}</span>
              <span className="flex items-center gap-3 text-subtle">
                {(e.sizeBytes / 1024).toFixed(0)} KB · {new Date(e.createdAt).toLocaleString("hr-HR")}
                {e.kind === "zip" && data.runs.some((r) => r.stage === "export" && (r.output as { exportId?: string } | undefined)?.exportId === e.id) && <a className="text-lime hover:underline" href={`/api/exports/${e.id}`}>Preuzmi</a>}
              </span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
