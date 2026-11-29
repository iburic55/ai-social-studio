"use client";
import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, ArrowRight, CheckCircle2, Clock, Database, ExternalLink, Gauge, HardDrive, ImageIcon, KeyRound, RefreshCw, ShieldAlert, Sparkles, Timer, Type, XCircle, Zap } from "lucide-react";
import type { AdminSnapshot, Health } from "@/lib/services/admin";
import { Badge, Button, Card, cx } from "./ui";
import { SecretsPanel } from "./secrets-panel";

type Data = AdminSnapshot & { health: Health };

const fmtMs = (ms: number) => (ms >= 60_000 ? `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s` : ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`);
const fmtBytes = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} kB`);
const ago = (iso: string | null, now: number) => {
  if (!iso) return "nikad";
  const s = Math.round((now - Date.parse(iso)) / 1000);
  return s < 60 ? `prije ${s} s` : s < 3600 ? `prije ${Math.round(s / 60)} min` : s < 86400 ? `prije ${Math.round(s / 3600)} h` : `prije ${Math.round(s / 86400)} d`;
};

const ROLE: Record<string, [string, "lime" | "info" | "muted" | "review"]> = {
  active: ["Aktivan", "lime"],
  fallback: ["Rezerva", "info"],
  available: ["Dostupan", "muted"],
  not_configured: ["Nije postavljen", "review"],
};

function Kpi({ icon: Icon, label, value, sub, tone = "fg" }: { icon: typeof Activity; label: string; value: string; sub?: string; tone?: "fg" | "pass" | "fail" | "review" | "lime" }) {
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-subtle">
        <Icon className="size-3.5" /> {label}
      </div>
      <div className={cx("mt-2 font-display text-[28px] font-bold leading-none tabular-nums", tone === "pass" && "text-pass", tone === "fail" && "text-fail", tone === "review" && "text-review", tone === "lime" && "text-lime")}>{value}</div>
      {sub && <div className="mt-1.5 text-[12px] text-muted">{sub}</div>}
    </div>
  );
}

function Ring({ frac, children }: { frac: number; children: React.ReactNode }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid size-12 place-items-center">
      <svg viewBox="0 0 44 44" className="absolute inset-0 -rotate-90">
        <circle cx="22" cy="22" r={r} fill="none" strokeWidth="4" className="stroke-raised" />
        <circle cx="22" cy="22" r={r} fill="none" strokeWidth="4" strokeLinecap="round" className="stroke-lime transition-[stroke-dashoffset] duration-500" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, Math.max(0, frac)))} />
      </svg>
      <span className="text-[10.5px] font-semibold tabular-nums">{children}</span>
    </div>
  );
}

function ProviderTile({ p, now }: { p: Data["cards"][number]; now: number }) {
  const [label, tone] = ROLE[p.role];
  const wait = p.nextFreeAt ? Math.max(0, Date.parse(p.nextFreeAt) - now) : 0;
  const usable = p.role !== "not_configured";
  return (
    <Card className={cx("flex flex-col p-4", p.role === "active" && "border-lime/40 bg-lime/[0.03]")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {p.kind === "text" ? <Type className="size-4 text-subtle" /> : <ImageIcon className="size-4 text-subtle" />}
            <span className="font-display text-[15px] font-semibold">{p.name}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            <Badge tone={tone}>{label}</Badge>
            {p.free ? <Badge tone="pass">Besplatno</Badge> : <Badge tone="muted">Plaćeno</Badge>}
            {p.needsKey && <Badge tone={p.keySet ? "pass" : "review"}>{p.keySet ? "Ključ postavljen" : "Treba ključ"}</Badge>}
          </div>
        </div>
        {usable && p.cooldownMs > 0 && (
          <div className="text-center" title="Vrijeme do sljedećeg besplatnog poziva">
            <Ring frac={1 - wait / p.cooldownMs}>{wait > 0 ? `${Math.ceil(wait / 1000)}s` : <Zap className="size-4 text-lime" />}</Ring>
            <div className="mt-0.5 text-[10px] text-subtle">{wait > 0 ? "pauza" : "spremno"}</div>
          </div>
        )}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-raised px-2 py-2">
          <div className="font-display text-[18px] font-semibold tabular-nums">{p.today.calls}</div>
          <div className="text-[10.5px] text-subtle">poziva danas</div>
        </div>
        <div className="rounded-lg bg-raised px-2 py-2">
          <div className={cx("font-display text-[18px] font-semibold tabular-nums", p.today.failed ? "text-review" : "")}>{p.today.calls ? Math.round((p.today.ok / p.today.calls) * 100) : 0}%</div>
          <div className="text-[10.5px] text-subtle">uspješno</div>
        </div>
        <div className="rounded-lg bg-raised px-2 py-2">
          <div className="font-display text-[18px] font-semibold tabular-nums">{p.today.avgMs ? fmtMs(p.today.avgMs) : "—"}</div>
          <div className="text-[10.5px] text-subtle">prosj. trajanje</div>
        </div>
      </div>

      <div className="mt-3">
        <div className="mb-1 flex items-center justify-between text-[12px]">
          <span className="text-muted">Preostalo danas</span>
          <span className="font-semibold tabular-nums">{p.remaining != null ? `${p.remaining}${p.dailyCap ? ` / ${p.dailyCap}` : ""}` : p.free && !p.needsKey ? "neograničeno (uz pauze)" : "prema računu"}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-raised">
          <div className={cx("h-full rounded-full", p.remaining != null && p.dailyCap && p.remaining / p.dailyCap < 0.15 ? "bg-fail" : "bg-lime")} style={{ width: `${p.remaining != null && p.dailyCap ? Math.max(2, (p.remaining / p.dailyCap) * 100) : 100}%`, opacity: p.remaining != null ? 1 : 0.35 }} />
        </div>
        {p.remainingSource && <div className="mt-1 text-[10.5px] text-subtle">izvor: {p.remainingSource}</div>}
      </div>

      <ul className="mt-3 space-y-1 text-[12px] text-muted">
        {p.limits.map((l) => (
          <li key={l} className="flex gap-1.5">
            <span className="mt-1.5 size-1 shrink-0 rounded-full bg-subtle" /> {l}
          </li>
        ))}
      </ul>
      {p.today.rateLimited > 0 && <div className="mt-2 flex items-center gap-1.5 text-[12px] text-review"><Timer className="size-3.5" /> {p.today.rateLimited}× čekanje na limit danas (automatski ponovljeno)</div>}
      {p.lastError && <div className="mt-2 line-clamp-2 text-[11.5px] text-fail/90" title={p.lastError}>Zadnja greška: {p.lastError}</div>}
      <div className="mt-auto flex items-center justify-between pt-3 text-[11.5px] text-subtle">
        <span>Zadnji poziv: {ago(p.lastAt, now)}</span>
        {p.signup && (
          <a href={p.signup} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-lime">
            {p.needsKey && !p.keySet ? "Nabavi ključ" : "Račun"} <ExternalLink className="size-3" />
          </a>
        )}
      </div>
    </Card>
  );
}

function HourChart({ hours }: { hours: Data["hours"] }) {
  const max = Math.max(1, ...hours.map((h) => h.text + h.image));
  return (
    <div>
      <div className="flex h-36 items-end gap-1">
        {hours.map((h) => {
          const total = h.text + h.image;
          const label = `${new Date(h.from).getHours()}:00 — tekst ${h.text}, slike ${h.image}${h.failed ? `, neuspjelo ${h.failed}` : ""}`;
          return (
            <div key={h.from} className="group relative flex h-full flex-1 flex-col justify-end" title={label}>
              <div className="flex w-full flex-col-reverse overflow-hidden rounded-t" style={{ height: `${(total / max) * 100}%`, minHeight: total ? 3 : 0 }}>
                <div className="bg-lime" style={{ height: `${total ? (h.text / total) * 100 : 0}%` }} />
                <div className="bg-info" style={{ height: `${total ? (h.image / total) * 100 : 0}%` }} />
              </div>
              {!total && <div className="h-px w-full bg-line" />}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[10.5px] text-subtle tabular-nums">
        <span>prije 24 h</span>
        <span>prije 12 h</span>
        <span>sada</span>
      </div>
      <div className="mt-2 flex gap-4 text-[11.5px] text-muted">
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-lime" /> tekst</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-info" /> slike</span>
      </div>
    </div>
  );
}

export function AdminDashboard({ initial, hosted = false }: { initial: Data | null; hosted?: boolean }) {
  const [data, setData] = useState<Data | null>(initial);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  // start from the server snapshot time so SSR and hydration render identical text
  const [now, setNow] = useState(() => (initial ? Date.parse(initial.generatedAt) : 0));
  const [auto, setAuto] = useState(true);

  const load = useCallback(async (force = false) => {
    setLoading(true);
    try {
      const r = await fetch(`/api/admin/status${force ? "?refresh=1" : ""}`, { cache: "no-store" });
      if (r.status === 401) return window.location.reload();
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setData(await r.json());
      setErr("");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initial) load();
  }, [initial, load]);
  useEffect(() => {
    if (!auto) return;
    const h = setInterval(() => load(), 5000);
    return () => clearInterval(h);
  }, [auto, load]);
  useEffect(() => {
    const h = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(h);
  }, []);

  if (!data) return <div className="p-10 text-muted">{err ? `Greška: ${err}` : "Učitavam…"}</div>;
  const k = data.kpi;
  const text = data.cards.filter((c) => c.kind === "text");
  const images = data.cards.filter((c) => c.kind === "image");

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-lime">
            <Gauge className="size-3.5" /> Admin
          </div>
          <h1 className="font-display text-3xl font-bold tracking-tight md:text-[34px]">Limiti i potrošnja AI-ja</h1>
          <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-muted">Koliko poziva je potrošeno danas, koliko još možeš, kada je sljedeći besplatni odgovor spreman i rade li besplatni servisi upravo sada.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setAuto(!auto)} className={cx("focus-ring flex h-10 items-center gap-2 rounded-lg border px-3 text-[13px]", auto ? "border-lime/30 bg-lime/10 text-lime" : "border-line-strong text-muted")}>
            <span className={cx("size-2 rounded-full", auto ? "animate-pulse bg-lime" : "bg-subtle")} /> {auto ? "Uživo · 5 s" : "Pauzirano"}
          </button>
          <Button onClick={() => load(true)} loading={loading} icon={<RefreshCw className="size-4" />}>
            Osvježi
          </Button>
        </div>
      </div>

      {/* active chain */}
      <Card className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
        <Sparkles className="size-5 shrink-0 text-lime" />
        <div className="flex-1 text-[13.5px]">
          <span className="text-muted">Tekst:</span> <b>{data.status.text.label}</b> <span className="text-subtle">({data.status.text.model})</span>
          <span className="mx-3 text-line-strong">|</span>
          <span className="text-muted">Slike:</span>{" "}
          {data.status.image.provider === "pollinations" ? (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <b>Pollinations Flux</b> <ArrowRight className="size-3.5 text-subtle" /> AI Horde <ArrowRight className="size-3.5 text-subtle" /> proceduralno
            </span>
          ) : (
            <b>{data.status.image.label}</b>
          )}
        </div>
        <div className="text-[12px] text-subtle">Provider se bira u .env.local (TEXT_PROVIDER / IMAGE_PROVIDER = auto)</div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi icon={Activity} label="AI poziva danas" value={String(k.callsToday)} sub={`${k.runsToday} pokretanja faza`} />
        <Kpi icon={CheckCircle2} label="Uspješnost" value={k.successRate == null ? "—" : `${k.successRate}%`} tone={k.successRate == null ? "fg" : k.successRate >= 90 ? "pass" : k.successRate >= 70 ? "review" : "fail"} sub={k.failedRunsToday ? `${k.failedRunsToday} faza nije uspjelo` : "nema neuspjelih faza"} />
        <Kpi icon={Clock} label="Prosj. trajanje" value={k.avgMs ? fmtMs(k.avgMs) : "—"} sub="po uspješnom AI pozivu" />
        <Kpi icon={Timer} label="Čekanja na limit" value={String(k.rateLimitedToday)} tone={k.rateLimitedToday ? "review" : "fg"} sub="automatski ponovljeno" />
        <Kpi icon={ImageIcon} label="Slike danas" value={`${k.aiImagesToday}`} tone="lime" sub={`AI · ${k.proceduralImagesToday} proceduralno · ${k.fallbackImagesToday} preko rezerve`} />
      </div>

      <section>
        <h2 className="mb-3 flex items-center gap-2 font-display text-[18px] font-semibold"><Type className="size-4 text-lime" /> Tekstualni AI</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {text.map((p) => <ProviderTile key={p.id} p={p} now={now} />)}
        </div>
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 font-display text-[18px] font-semibold"><ImageIcon className="size-4 text-lime" /> Generiranje slika</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {images.map((p) => <ProviderTile key={p.id} p={p} now={now} />)}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5">
          <h3 className="mb-4 flex items-center gap-2 font-display text-[16px] font-semibold"><Activity className="size-4 text-lime" /> AI pozivi u zadnja 24 h</h3>
          <HourChart hours={data.hours} />
        </Card>
        <Card className="p-5">
          <h3 className="mb-3 flex items-center gap-2 font-display text-[16px] font-semibold"><ShieldAlert className="size-4 text-lime" /> Status servisa uživo</h3>
          <ul className="space-y-2.5">
            {data.health.map((h) => (
              <li key={h.id} className="flex items-start gap-2.5 rounded-lg bg-raised px-3 py-2.5">
                {h.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-pass" /> : <XCircle className="mt-0.5 size-4 shrink-0 text-fail" />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 text-[13px] font-medium">
                    {h.name} <span className="text-[11px] font-normal tabular-nums text-subtle">{h.ms} ms</span>
                  </div>
                  <div className="truncate text-[12px] text-muted">{h.detail}</div>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11.5px] text-subtle">Provjera ne troši limite generiranja (čita samo popis modela). Osvježava se svakih 30 s.</p>
        </Card>
      </div>

      <Card>
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h3 className="flex items-center gap-2 font-display text-[16px] font-semibold"><Zap className="size-4 text-lime" /> Zadnji AI pozivi</h3>
          <span className="text-[12px] text-subtle">bez sadržaja promptova i ključeva</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead className="text-left text-[11px] uppercase tracking-wide text-subtle">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Vrijeme</th>
                <th className="px-3 py-2.5 font-semibold">Provider</th>
                <th className="px-3 py-2.5 font-semibold">Vrsta</th>
                <th className="px-3 py-2.5 font-semibold">Model</th>
                <th className="px-3 py-2.5 text-right font-semibold">Trajanje</th>
                <th className="px-5 py-2.5 font-semibold">Rezultat</th>
              </tr>
            </thead>
            <tbody>
              {data.recent.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-muted">Još nema AI poziva. Pokreni „Istraži i popuni s AI” ili autopilot kampanje.</td>
                </tr>
              )}
              {data.recent.map((e, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="whitespace-nowrap px-5 py-2 tabular-nums text-muted">{new Date(e.t).toLocaleTimeString("hr-HR")}</td>
                  <td className="px-3 py-2">{e.provider}{e.fallback ? <span className="ml-1 text-[10.5px] text-info">rezerva</span> : null}</td>
                  <td className="px-3 py-2 text-muted">{e.kind === "text" ? "tekst" : "slika"}</td>
                  <td className="max-w-[220px] truncate px-3 py-2 text-muted">{e.model ?? "—"}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{fmtMs(e.ms)}</td>
                  <td className="px-5 py-2">
                    {e.ok ? (
                      <span className="inline-flex items-center gap-1 text-pass"><CheckCircle2 className="size-3.5" /> OK</span>
                    ) : e.rateLimited ? (
                      <span className="inline-flex items-center gap-1 text-review" title={e.error}><Timer className="size-3.5" /> limit · ponovljeno</span>
                    ) : (
                      <span className="inline-flex max-w-[260px] items-center gap-1 truncate text-fail" title={e.error}><AlertTriangle className="size-3.5 shrink-0" /> {e.error ?? "greška"}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <h3 className="mb-3 flex items-center gap-2 font-display text-[16px] font-semibold"><HardDrive className="size-4 text-lime" /> Pohrana</h3>
          <dl className="grid grid-cols-2 gap-y-2 text-[13px]">
            <dt className="text-muted">Backend</dt><dd className="text-right">{data.storage.backend === "local" ? "Lokalno (JSON)" : "Supabase"}</dd>
            <dt className="text-muted">Veličina podataka</dt><dd className="text-right tabular-nums">{data.storage.bytes != null ? fmtBytes(data.storage.bytes) : "—"}</dd>
            <dt className="text-muted">Brendovi / kampanje</dt><dd className="text-right tabular-nums">{data.storage.brands} / {data.storage.campaigns}</dd>
            <dt className="text-muted">Generirane slike</dt><dd className="text-right tabular-nums">{data.storage.images}</dd>
            <dt className="text-muted">Exporti</dt><dd className="text-right tabular-nums">{data.storage.exports}</dd>
            <dt className="text-muted">Log potrošnje</dt><dd className="text-right tabular-nums">{fmtBytes(data.storage.usageLogBytes)}</dd>
          </dl>
        </Card>
        <Card className="p-5">
          <h3 className="mb-3 flex items-center gap-2 font-display text-[16px] font-semibold"><Database className="size-4 text-lime" /> Ograničenja aplikacije</h3>
          <ul className="space-y-2 text-[13px]">
            {data.appLimits.map((l) => (
              <li key={l.k}>
                <div className="text-muted">{l.k}</div>
                <div>{l.v}</div>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <h3 className="mb-3 flex items-center gap-2 font-display text-[16px] font-semibold"><KeyRound className="size-4 text-lime" /> Brže i više poziva</h3>
          <p className="text-[13px] text-muted">Dodaj besplatni ključ u šifrirani trezor ispod (bez ponovnog pokretanja) ili u <code className="rounded bg-raised px-1">.env.local</code>. Aplikacija ga automatski koristi (TEXT_PROVIDER=auto).</p>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-raised p-3 text-[11.5px] leading-relaxed text-muted">{`GEMINI_API_KEY=...   # aistudio.google.com
GROQ_API_KEY=...     # console.groq.com
POLLINATIONS_API_KEY=...`}</pre>
          <p className="mt-2 text-[11.5px] text-subtle">Ključevi se nikad ne prikazuju niti šalju u preglednik — ovdje se vidi samo jesu li postavljeni.</p>
        </Card>
      </div>
      {hosted ? (
        <div className="rounded-2xl border border-info/25 bg-info/5 p-4 text-[13px] text-info">
          <b>API ključevi na hostingu</b> postavljaju se u Vercel → Project → Settings → Environment Variables (npr. <code>GEMINI_API_KEY</code>, <code>GROQ_API_KEY</code>). Vercel ih čuva šifrirane; aplikacija ih samo čita, a lokalni šifrirani trezor ovdje nije potreban.
        </div>
      ) : (
        <SecretsPanel />
      )}

      <p className="text-center text-[11.5px] text-subtle">Ažurirano {new Date(data.generatedAt).toLocaleTimeString("hr-HR")} · podaci iz data/usage.jsonl (zadnjih 7 dana)</p>
    </div>
  );
}
