"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { CalendarPlus, ChevronLeft, ChevronRight, Lightbulb } from "lucide-react";
import { Badge, Button, ErrorBox, Field, Modal, PageHeader, Spinner, inputCls, useToast } from "@/components/ui";
import { Thumb } from "@/components/thumbs";
import { api, useApi } from "@/lib/client";
import { typeLabel } from "@/lib/catalog";
import { STATUS_LABEL, STATUS_TONE, type Overview } from "@/lib/overview";
import type { Content } from "@/lib/types";
import { cx, dayKey } from "@/lib/util";

const WEEKDAYS = ["Pon", "Uto", "Sri", "Čet", "Pet", "Sub", "Ned"];

export default function Planner() {
  const { data, error, reload } = useApi<Overview>("/api/overview");
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [schedule, setSchedule] = useState<{ content: Content | null; date: string } | null>(null);
  const toast = useToast();

  const days = useMemo(() => {
    const first = new Date(month);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(first);
    start.setDate(1 - offset);
    return [...Array(42)].map((_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [month]);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const byDay = new Map<string, Content[]>();
  for (const c of data.contents) if (c.scheduledAt) byDay.set(dayKey(new Date(c.scheduledAt)), [...(byDay.get(dayKey(new Date(c.scheduledAt))) ?? []), c]);
  const unscheduled = data.contents.filter((c) => !c.scheduledAt && c.status !== "published");
  const today = dayKey(new Date());

  const save = async (c: Content, date: string, time: string) => {
    const at = new Date(`${date}T${time || "19:00"}`).getTime();
    try {
      await api(`/api/contents/${c.id}`, { method: "PATCH", json: { scheduledAt: at, status: c.status === "published" ? "published" : "scheduled" } });
      toast("Objava je zakazana.");
      setSchedule(null);
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    }
  };
  const unschedule = async (c: Content) => {
    await api(`/api/contents/${c.id}`, { method: "PATCH", json: { scheduledAt: null, status: c.lastRenderId ? "ready" : "draft" } });
    setSchedule(null);
    reload();
  };

  return (
    <div className="animate-fade-up">
      <PageHeader eyebrow="Content planner" title="Kalendar objava" subtitle="Rasporedite gotove objave. Automatsko objavljivanje na Instagram planirano je za sljedeću fazu — zasad je ovo plan za ručno objavljivanje." />
      <div className="grid lg:grid-cols-[1fr_300px] gap-6 items-start">
        <div className="card p-3 sm:p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="h-display text-3xl capitalize">{new Intl.DateTimeFormat("hr-HR", { month: "long", year: "numeric" }).format(month)}</h2>
            <div className="flex gap-1">
              <Button size="sm" variant="secondary" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} icon={<ChevronLeft className="size-4" />} aria-label="Prethodni mjesec" />
              <Button size="sm" variant="secondary" onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}>
                Danas
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} icon={<ChevronRight className="size-4" />} aria-label="Sljedeći mjesec" />
            </div>
          </div>
          <div className="grid grid-cols-7 text-[11px] text-muted mb-1">
            {WEEKDAYS.map((w) => (
              <div key={w} className="px-1.5 py-1">
                {w}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {days.map((d) => {
              const k = dayKey(d);
              const items = byDay.get(k) ?? [];
              const out = d.getMonth() !== month.getMonth();
              return (
                <button key={k} onClick={() => setSchedule({ content: null, date: k })} className={cx("min-h-[72px] sm:min-h-[100px] rounded-xl border p-1.5 text-left align-top flex flex-col gap-1 transition hover:border-gold", out ? "bg-ivory/60 border-transparent text-muted/60" : "bg-white border-line", k === today && "ring-2 ring-gold/50")}>
                  <span className="text-[11px] font-medium">{d.getDate()}</span>
                  {items.map((c) => (
                    <Link key={c.id} href={`/editor/${c.id}`} onClick={(e) => e.stopPropagation()} className={cx("rounded-md px-1.5 py-1 text-[10.5px] leading-tight truncate", c.status === "published" ? "bg-[#e6efe7] text-success" : "bg-ink text-ivory")}>
                      {new Date(c.scheduledAt!).toLocaleTimeString("hr-HR", { hour: "2-digit", minute: "2-digit" })} {c.title}
                    </Link>
                  ))}
                </button>
              );
            })}
          </div>
        </div>
        <aside className="space-y-4">
          <div className="card p-4">
            <div className="h-display text-2xl mb-3">Za zakazati</div>
            {unscheduled.length === 0 && <p className="text-sm text-muted">Sve objave su zakazane ili objavljene.</p>}
            <div className="space-y-2">
              {unscheduled.slice(0, 12).map((c) => (
                <div key={c.id} className="flex items-center gap-3">
                  <Thumb id={c.coverMediaId ?? c.clips[0]?.mediaId} className="size-11 rounded-lg" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm truncate">{c.title}</div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>
                      <span className="text-[11px] text-muted">{typeLabel(c.type)}</span>
                    </div>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => setSchedule({ content: c, date: today })} icon={<CalendarPlus className="size-4" />} aria-label="Zakaži" />
                </div>
              ))}
            </div>
          </div>
          <div className="card p-4 text-sm">
            <div className="flex items-center gap-2 font-medium mb-2">
              <Lightbulb className="size-4 text-gold" /> Prijedlozi termina
            </div>
            <ul className="space-y-1.5 text-muted text-[13px]">
              <li>• Utorak i četvrtak, 19:00–21:00</li>
              <li>• Nedjelja, 10:00–12:00</li>
              <li>• 3–4 Reelsa tjedno + Story svaki dan</li>
            </ul>
            <p className="text-[11px] text-muted mt-3">Opća preporuka, ne analiza vašeg profila. AI prijedlozi na temelju Instagram statistike: planirano.</p>
          </div>
        </aside>
      </div>

      {schedule && <ScheduleModal state={schedule} contents={data.contents} onClose={() => setSchedule(null)} onSave={save} onUnschedule={unschedule} />}
    </div>
  );
}

function ScheduleModal({ state, contents, onClose, onSave, onUnschedule }: { state: { content: Content | null; date: string }; contents: Content[]; onClose: () => void; onSave: (c: Content, date: string, time: string) => void; onUnschedule: (c: Content) => void }) {
  const [cid, setCid] = useState(state.content?.id ?? contents.find((c) => !c.scheduledAt)?.id ?? contents[0]?.id ?? "");
  const [date, setDate] = useState(state.date);
  const [time, setTime] = useState("19:00");
  const c = contents.find((x) => x.id === cid);
  return (
    <Modal
      open
      onClose={onClose}
      title="Zakaži objavu"
      footer={
        <>
          {c?.scheduledAt && (
            <Button variant="ghost" onClick={() => onUnschedule(c)}>
              Ukloni iz kalendara
            </Button>
          )}
          <Button disabled={!c} onClick={() => c && onSave(c, date, time)}>
            Zakaži
          </Button>
        </>
      }
    >
      {contents.length === 0 ? (
        <p className="text-sm text-muted">Još nema objava za zakazati.</p>
      ) : (
        <div className="space-y-4">
          <Field label="Objava">
            <select className={inputCls} value={cid} onChange={(e) => setCid(e.target.value)}>
              {contents.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Datum">
              <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Vrijeme">
              <input type="time" className={inputCls} value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          </div>
        </div>
      )}
    </Modal>
  );
}
