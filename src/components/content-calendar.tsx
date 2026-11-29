"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Clock, Download, ExternalLink, GripVertical, Sparkles, X } from "lucide-react";
import type { CalendarPost } from "@/lib/services/calendar";
import { Badge, Button, Input, api, cx, useToast } from "./ui";

const DOW = ["Pon", "Uto", "Sri", "Čet", "Pet", "Sub", "Ned"];
const MONTHS = ["siječanj", "veljača", "ožujak", "travanj", "svibanj", "lipanj", "srpanj", "kolovoz", "rujan", "listopad", "studeni", "prosinac"];
const FUNNEL_TONE: Record<string, string> = { awareness: "bg-info", consideration: "bg-violet", conversion: "bg-lime", engagement: "bg-pink", retention: "bg-review" };
/** General heuristic for a Croatian fitness/lifestyle audience — not data from the account. */
const SLOTS: { dow: number; h: number; m: number; why: string }[] = [
  { dow: 2, h: 18, m: 30, why: "utorak navečer, nakon posla" },
  { dow: 4, h: 19, m: 0, why: "četvrtak navečer" },
  { dow: 6, h: 10, m: 30, why: "subota ujutro, vikend skrolanje" },
];

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const isoDow = (d: Date) => ((d.getDay() + 6) % 7) + 1; // 1 = Mon … 7 = Sun
const time = (iso: string) => new Date(iso).toLocaleTimeString("hr-HR", { hour: "2-digit", minute: "2-digit" });
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return `${dayKey(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

function monthGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  const start = new Date(first);
  start.setDate(1 - (isoDow(first) - 1));
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return d;
  });
}

function Thumb({ p, size = "size-8" }: { p: CalendarPost; size?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return p.cover ? <img src={`/api/slides/${p.cover.id}/render?v=${p.cover.version}`} alt="" className={cx(size, "shrink-0 rounded-md object-cover ring-1 ring-line")} /> : <span className={cx(size, "grid shrink-0 place-items-center rounded-md bg-raised text-[10px] text-subtle")}>{p.order + 1}</span>;
}

export function ContentCalendar({ initial }: { initial: CalendarPost[] }) {
  const toast = useToast();
  const [posts, setPosts] = useState(initial);
  const [cursor, setCursor] = useState(() => {
    const first = initial.filter((p) => p.scheduledAt).map((p) => new Date(p.scheduledAt!)).sort((a, b) => +a - +b)[0];
    const d = first && first > new Date() ? first : new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [today, setToday] = useState("");
  useEffect(() => setToday(dayKey(new Date())), []);
  const [editing, setEditing] = useState<CalendarPost | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overDay, setOverDay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const byDay = useMemo(() => {
    const m = new Map<string, CalendarPost[]>();
    for (const p of posts) {
      if (!p.scheduledAt) continue;
      const k = dayKey(new Date(p.scheduledAt));
      m.set(k, [...(m.get(k) ?? []), p].sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!)));
    }
    return m;
  }, [posts]);
  const unscheduled = posts.filter((p) => !p.scheduledAt);
  const scheduled = posts.filter((p) => p.scheduledAt).sort((a, b) => a.scheduledAt!.localeCompare(b.scheduledAt!));
  const days = monthGrid(cursor.y, cursor.m);

  const save = async (id: string, scheduledAt: string | null, quiet = false) => {
    const prev = posts;
    setPosts((ps) => ps.map((p) => (p.id === id ? { ...p, scheduledAt } : p)));
    try {
      await api(`/api/concepts/${id}/schedule`, { method: "PATCH", json: { scheduledAt } });
      if (!quiet) toast(scheduledAt ? `Zakazano: ${new Date(scheduledAt).toLocaleString("hr-HR", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}` : "Uklonjeno iz kalendara");
    } catch (e) {
      setPosts(prev);
      toast((e as Error).message, "err");
    }
  };

  const dropOn = (d: Date) => {
    const p = posts.find((x) => x.id === dragId);
    setDragId(null);
    setOverDay(null);
    if (!p) return;
    const t = p.scheduledAt ? new Date(p.scheduledAt) : null;
    const next = new Date(d);
    next.setHours(t ? t.getHours() : 18, t ? t.getMinutes() : 30, 0, 0);
    save(p.id, next.toISOString());
  };

  /** Next Tue / Thu / Sat slots from tomorrow on, in post order (awareness first). */
  const suggest = async () => {
    const list = [...unscheduled].sort((a, b) => a.campaignName.localeCompare(b.campaignName) || a.order - b.order);
    if (!list.length) return toast("Sve objave su već u kalendaru.");
    setBusy(true);
    const taken = new Set(scheduled.map((p) => dayKey(new Date(p.scheduledAt!))));
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const plan: [CalendarPost, Date][] = [];
    for (let guard = 0; plan.length < list.length && guard < 120; guard++, d.setDate(d.getDate() + 1)) {
      const slot = SLOTS.find((s) => s.dow === isoDow(d));
      if (!slot || taken.has(dayKey(d))) continue;
      const at = new Date(d);
      at.setHours(slot.h, slot.m, 0, 0);
      plan.push([list[plan.length], at]);
    }
    for (const [p, at] of plan) await save(p.id, at.toISOString(), true);
    setBusy(false);
    const first = plan[0]?.[1];
    if (first) setCursor({ y: first.getFullYear(), m: first.getMonth() });
    toast(`Raspoređeno ${plan.length} objava (uto / čet / sub). Povuci ih za promjenu dana.`);
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 rounded-2xl border border-line bg-panel">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <div className="flex items-center gap-1">
            <Button size="sm" variant="ghost" aria-label="Prethodni mjesec" onClick={() => setCursor((c) => (c.m === 0 ? { y: c.y - 1, m: 11 } : { y: c.y, m: c.m - 1 }))} icon={<ChevronLeft className="size-4" />} />
            <Button size="sm" variant="ghost" aria-label="Sljedeći mjesec" onClick={() => setCursor((c) => (c.m === 11 ? { y: c.y + 1, m: 0 } : { y: c.y, m: c.m + 1 }))} icon={<ChevronRight className="size-4" />} />
          </div>
          <h2 className="font-display text-[19px] font-semibold capitalize">{MONTHS[cursor.m]} {cursor.y}</h2>
          <Button size="sm" variant="ghost" onClick={() => { const d = new Date(); setCursor({ y: d.getFullYear(), m: d.getMonth() }); }}>Danas</Button>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button size="sm" variant="primary" loading={busy} icon={<Sparkles className="size-3.5" />} onClick={suggest} disabled={!unscheduled.length}>Predloži raspored</Button>
            <a href="/api/calendar" className={cx("focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-raised px-3 text-[13px] hover:border-subtle", !scheduled.length && "pointer-events-none opacity-45")} aria-disabled={!scheduled.length}>
              <Download className="size-3.5" /> Izvoz .ics
            </a>
          </div>
        </div>

        {/* month grid (tablet / desktop) */}
        <div className="hidden md:block">
          <div className="grid grid-cols-7 border-b border-line text-center text-[11px] font-semibold uppercase tracking-[0.12em] text-subtle">
            {DOW.map((d) => <div key={d} className="py-2">{d}</div>)}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d, i) => {
              const k = dayKey(d);
              const inMonth = d.getMonth() === cursor.m;
              const items = byDay.get(k) ?? [];
              const slot = SLOTS.find((s) => s.dow === isoDow(d));
              return (
                <div
                  key={k}
                  onDragOver={(e) => { e.preventDefault(); setOverDay(k); }}
                  onDragLeave={() => setOverDay((o) => (o === k ? null : o))}
                  onDrop={(e) => { e.preventDefault(); dropOn(d); }}
                  className={cx("min-h-[112px] border-line p-1.5 transition-colors", i % 7 !== 6 && "border-r", i < 35 && "border-b", !inMonth && "bg-raised/30", overDay === k && "bg-lime/10 ring-2 ring-inset ring-lime/50")}
                >
                  <div className="mb-1 flex items-center justify-between px-0.5">
                    <span className={cx("grid size-6 place-items-center rounded-full text-[12px] tabular-nums", k === today ? "bg-lime font-bold text-on-accent" : inMonth ? "text-fg" : "text-subtle")}>{d.getDate()}</span>
                    {slot && inMonth && !items.length && <span title={`Preporučeni termin: ${slot.why}`} className="text-[10px] text-subtle">★ {slot.h}:{String(slot.m).padStart(2, "0")}</span>}
                  </div>
                  <div className="space-y-1">
                    {items.map((p) => (
                      <button
                        key={p.id}
                        draggable
                        onDragStart={() => setDragId(p.id)}
                        onDragEnd={() => { setDragId(null); setOverDay(null); }}
                        onClick={() => setEditing(p)}
                        className={cx("group flex w-full items-center gap-1.5 rounded-lg border border-line bg-panel p-1 text-left shadow-sm transition hover:border-lime/50", dragId === p.id && "opacity-40")}
                        title={`${p.title} · ${p.campaignName}`}
                      >
                        <Thumb p={p} size="size-7" />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1 text-[10.5px] text-muted"><span className={cx("size-1.5 rounded-full", FUNNEL_TONE[p.funnel] ?? "bg-subtle")} />{time(p.scheduledAt!)}</span>
                          <span className="block truncate text-[11.5px] font-medium">{p.title}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* agenda (mobile) */}
        <div className="divide-y divide-line md:hidden">
          {scheduled.length === 0 && <p className="p-5 text-center text-[13px] text-muted">Još nema zakazanih objava. Klikni „Predloži raspored”.</p>}
          {scheduled.map((p) => (
            <button key={p.id} onClick={() => setEditing(p)} className="flex w-full items-center gap-3 p-3 text-left">
              <Thumb p={p} size="size-12" />
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] text-lime">{new Date(p.scheduledAt!).toLocaleString("hr-HR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</span>
                <span className="block truncate font-medium">{p.title}</span>
                <span className="block truncate text-[12px] text-muted">{p.campaignName}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* side: unscheduled + tips */}
      <aside className="space-y-4">
        <div className="rounded-2xl border border-line bg-panel p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-display text-[15px] font-semibold"><CalendarPlus className="size-4 text-lime" /> Neraspoređeno</h3>
            <Badge tone={unscheduled.length ? "review" : "pass"}>{unscheduled.length}</Badge>
          </div>
          {unscheduled.length === 0 ? (
            <p className="text-[12.5px] text-muted">Sve objave su u kalendaru. 🎉</p>
          ) : (
            <div className="space-y-1.5">
              {unscheduled.map((p) => (
                <div key={p.id} draggable onDragStart={() => setDragId(p.id)} onDragEnd={() => { setDragId(null); setOverDay(null); }} className="group flex cursor-grab items-center gap-2 rounded-xl border border-line bg-raised/40 p-2 active:cursor-grabbing">
                  <GripVertical className="size-4 shrink-0 text-subtle" />
                  <Thumb p={p} size="size-10" />
                  <button className="min-w-0 flex-1 text-left" onClick={() => setEditing(p)}>
                    <span className="block truncate text-[13px] font-medium">{p.title}</span>
                    <span className="block truncate text-[11.5px] text-muted">{p.brandName} · objava {p.order + 1}</span>
                  </button>
                </div>
              ))}
              <p className="pt-1 text-[11.5px] text-subtle">Povuci objavu na dan u kalendaru ili je klikni i upiši termin.</p>
            </div>
          )}
        </div>
        <div className="rounded-2xl border border-line bg-panel p-4 text-[12.5px]">
          <h3 className="mb-2 flex items-center gap-2 font-display text-[15px] font-semibold"><Clock className="size-4 text-info" /> Preporučeni termini</h3>
          <ul className="space-y-1 text-muted">
            {SLOTS.map((s) => <li key={s.dow}>★ <b className="text-fg">{DOW[s.dow - 1]} {s.h}:{String(s.m).padStart(2, "0")}</b>: {s.why}</li>)}
          </ul>
          <p className="mt-2 text-[11.5px] text-subtle">Opća heuristika za fitness i lifestyle publiku u HR. Kad račun ima Instagram Insights, provjeri stvarna vremena aktivnosti pratitelja.</p>
          <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
            {Object.entries({ awareness: "Awareness", consideration: "Consideration", conversion: "Conversion", engagement: "Engagement" }).map(([k, l]) => (
              <span key={k} className="flex items-center gap-1 text-muted"><span className={cx("size-2 rounded-full", FUNNEL_TONE[k])} />{l}</span>
            ))}
          </div>
        </div>
      </aside>

      {editing && <EditDialog post={editing} onClose={() => setEditing(null)} onSave={(iso) => { save(editing.id, iso); setEditing(null); }} />}
    </div>
  );
}

function EditDialog({ post, onClose, onSave }: { post: CalendarPost; onClose: () => void; onSave: (iso: string | null) => void }) {
  const [value, setValue] = useState(() => {
    if (post.scheduledAt) return toLocalInput(post.scheduledAt);
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(18, 30, 0, 0);
    return toLocalInput(d.toISOString());
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-scrim/60 p-4 backdrop-blur-sm" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Termin objave" className="w-full max-w-md rounded-2xl border border-line-strong bg-panel p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-start gap-3">
          <Thumb p={post} size="size-16" />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-lime">{post.brandName} · objava {post.order + 1}</div>
            <div className="font-display text-[17px] font-semibold leading-tight">{post.title}</div>
            <div className="truncate text-[12px] text-muted">{post.campaignName}</div>
          </div>
          <button onClick={onClose} aria-label="Zatvori" className="text-subtle hover:text-fg"><X className="size-5" /></button>
        </div>
        {post.caption && <p className="mb-4 line-clamp-3 rounded-lg bg-raised/50 p-2.5 text-[12.5px] text-muted">{post.caption}</p>}
        <label className="mb-1.5 flex items-center gap-1.5 text-[12px] font-medium text-muted"><CalendarDays className="size-3.5" /> Datum i vrijeme objave</label>
        <Input type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="primary" disabled={!value} onClick={() => onSave(new Date(value).toISOString())}>Spremi termin</Button>
          {post.scheduledAt && <Button variant="danger" onClick={() => onSave(null)}>Ukloni iz kalendara</Button>}
          <Link href={`/campaigns/${post.campaignId}`} className="ml-auto inline-flex items-center gap-1 text-[13px] text-lime hover:underline">Uredi objavu <ExternalLink className="size-3.5" /></Link>
        </div>
      </div>
    </div>
  );
}
