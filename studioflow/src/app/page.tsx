"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Clapperboard, Download, FolderOpen, ImagePlus, Palette, Plus, Sparkles, Wand2 } from "lucide-react";
import { Badge, Button, ErrorBox, Spinner, useToast } from "@/components/ui";
import { NewProjectDialog } from "@/components/project-dialog";
import { Thumb } from "@/components/thumbs";
import { api, useApi } from "@/lib/client";
import { catLabel, typeLabel } from "@/lib/catalog";
import { STATUS_LABEL, STATUS_TONE, type Overview } from "@/lib/overview";
import { relTime, cx } from "@/lib/util";

export default function Dashboard() {
  const { data, error, reload } = useApi<Overview>("/api/overview");
  const [newOpen, setNewOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const toast = useToast();

  const seed = async () => {
    setSeeding(true);
    try {
      await api("/api/demo", { method: "POST", json: { which: "all" } });
      toast("Demo projekti su učitani.");
      await reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    } finally {
      setSeeding(false);
    }
  };

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data)
    return (
      <div className="grid place-items-center h-[60vh]">
        <Spinner />
      </div>
    );

  const { projects, contents, renders, brand, counts, thumbs } = data;
  const videos = contents.filter((c) => c.type !== "carousel");
  const exported = renders.filter((r) => r.status === "done");
  const photos = Object.values(counts).reduce((a, c) => a + c.photos, 0);
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Dobro jutro" : hour < 18 ? "Dobar dan" : "Dobra večer";
  const coverOf = (c: (typeof contents)[number]) => c.coverMediaId ?? c.clips[0]?.mediaId;

  // weekly activity (last 7 days): contents created + exports
  const days = [...Array(7)].map((_, i) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (6 - i));
    const start = d.getTime();
    const end = start + 86400000;
    return {
      label: new Intl.DateTimeFormat("hr-HR", { weekday: "short" }).format(d),
      created: contents.filter((c) => c.createdAt >= start && c.createdAt < end).length,
      exports: exported.filter((r) => (r.finishedAt ?? 0) >= start && (r.finishedAt ?? 0) < end).length,
    };
  });
  const maxDay = Math.max(1, ...days.map((d) => d.created + d.exports));

  return (
    <div className="animate-fade-up">
      {/* hero */}
      <section className="relative overflow-hidden rounded-3xl bg-ink text-ivory px-6 py-8 md:px-10 md:py-12 mb-8">
        <div className="absolute -right-24 -top-24 size-[420px] rounded-full bg-gold/15 blur-3xl" />
        <div className="absolute right-10 bottom-[-120px] size-[300px] rounded-full bg-[#7a5a2c]/30 blur-3xl" />
        <div className="relative max-w-2xl">
          <div className="text-[11px] uppercase tracking-[0.22em] text-gold-2 mb-3">{brand.studioName}</div>
          <h1 className="h-display text-[40px] md:text-[56px] leading-[0.98]">
            {greet}, {brand.ownerName || "fotografe"}.
          </h1>
          <p className="mt-3 text-[#cfc5b6] text-[15px] md:text-base max-w-xl">Učitajte fotografije sa snimanja, odaberite stil i za nekoliko minuta preuzmite gotov Reel s opisom i hashtagovima.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button variant="gold" size="lg" icon={<Plus className="size-5" />} onClick={() => setNewOpen(true)}>
              Novi projekt
            </Button>
            <Link href="/create">
              <Button size="lg" variant="secondary" className="!bg-transparent !text-ivory !border-[#4a4036] hover:!bg-ink-3" icon={<Sparkles className="size-5 text-gold-2" />}>
                Kreiraj sadržaj
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* stats */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4 mb-8">
        {[
          { label: "Projekti", value: projects.length, icon: FolderOpen },
          { label: "Fotografije", value: photos, icon: ImagePlus },
          { label: "Izrađeni Reelsi i videi", value: videos.length, icon: Clapperboard },
          { label: "MP4 / ZIP exporti", value: exported.length, icon: Download },
        ].map((s) => (
          <div key={s.label} className="card p-4 md:p-5">
            <div className="flex items-center justify-between">
              <span className="text-[13px] text-muted">{s.label}</span>
              <s.icon className="size-4 text-gold" />
            </div>
            <div className="h-display text-[40px] leading-none mt-3">{s.value}</div>
          </div>
        ))}
      </section>

      {projects.length === 0 ? (
        <section className="card p-8 md:p-12 text-center">
          <div className="mx-auto size-14 rounded-2xl bg-gold-soft text-gold grid place-items-center mb-4">
            <Wand2 className="size-6" />
          </div>
          <h2 className="h-display text-3xl">Krenimo s prvim projektom</h2>
          <p className="text-muted mt-2 max-w-lg mx-auto">Kreirajte projekt i učitajte vlastite fotografije (JPG, PNG, WebP ili MP4), ili najprije isprobajte proces na demonstracijskom projektu.</p>
          <div className="mt-6 flex flex-wrap gap-3 justify-center">
            <Button onClick={() => setNewOpen(true)} icon={<Plus className="size-4" />}>
              Novi projekt
            </Button>
            <Button variant="secondary" onClick={seed} loading={seeding}>
              Učitaj demo projekte
            </Button>
          </div>
          <p className="text-xs text-muted mt-4">Demo fotografije su ilustracije generirane u aplikaciji, ne stvarni klijenti.</p>
        </section>
      ) : (
        <div className="grid lg:grid-cols-3 gap-6">
          <section className="lg:col-span-2">
            <SectionTitle title="Posljednji projekti" href="/projects" />
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
              {projects.slice(0, 6).map((p) => (
                <Link key={p.id} href={`/projects/${p.id}`} className="group card overflow-hidden">
                  <div className="aspect-[4/5] overflow-hidden">
                    <Thumb id={thumbs[p.id]} className="w-full h-full group-hover:scale-[1.03] transition duration-500" />
                  </div>
                  <div className="p-3">
                    <div className="font-medium text-[14px] truncate">{p.name}</div>
                    <div className="text-xs text-muted mt-0.5">
                      {catLabel(p.category)} · {counts[p.id]?.photos ?? 0} fotografija
                    </div>
                  </div>
                </Link>
              ))}
            </div>

            <SectionTitle title="Nedavno izrađene objave" href="/archive" className="mt-8" />
            {contents.length === 0 ? (
              <div className="card p-6 text-sm text-muted">
                Još nema objava. <Link href="/create" className="text-gold font-medium">Kreirajte prvi Reel →</Link>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {contents.slice(0, 8).map((c) => (
                  <Link key={c.id} href={`/editor/${c.id}`} className="group">
                    <div className="relative aspect-[9/16] rounded-2xl overflow-hidden bg-sand">
                      <Thumb id={coverOf(c)} className="w-full h-full group-hover:scale-[1.03] transition duration-500" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent" />
                      <div className="absolute top-2 left-2">
                        <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>
                      </div>
                      <div className="absolute bottom-2 left-2 right-2 text-white">
                        <div className="text-[12px] font-medium leading-tight line-clamp-2">{c.title}</div>
                        <div className="text-[10.5px] opacity-80 mt-0.5">
                          {typeLabel(c.type)} · {c.format}
                        </div>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <aside className="space-y-6">
            <div className="card p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="h-display text-2xl">Tjedni pregled</h3>
                <span className="text-xs text-muted">zadnjih 7 dana</span>
              </div>
              <div className="flex items-end gap-2 h-32">
                {days.map((d, i) => (
                  <div key={i} className="flex-1 flex flex-col items-center gap-1.5">
                    <div className="w-full flex flex-col justify-end h-24 gap-[2px]" title={`${d.created} objava, ${d.exports} exporta`}>
                      <div className="w-full rounded-t-md bg-gold" style={{ height: `${(d.exports / maxDay) * 100}%` }} />
                      <div className={cx("w-full bg-ink/80", d.exports ? "" : "rounded-t-md")} style={{ height: `${(d.created / maxDay) * 100}%` }} />
                      {d.created + d.exports === 0 && <div className="w-full h-1 rounded bg-line" />}
                    </div>
                    <span className="text-[10.5px] text-muted capitalize">{d.label}</span>
                  </div>
                ))}
              </div>
              <div className="flex gap-4 mt-3 text-xs text-muted">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-sm bg-ink/80" /> nove objave
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-sm bg-gold" /> exporti
                </span>
              </div>
            </div>

            <div className="card p-5">
              <h3 className="h-display text-2xl mb-3">Brzi prečaci</h3>
              <div className="space-y-1">
                {[
                  { href: "/create", icon: Sparkles, label: "AI Creator", sub: "Fotografije → Reel" },
                  { href: "/projects", icon: ImagePlus, label: "Učitaj fotografije", sub: "U postojeći projekt" },
                  { href: "/brand", icon: Palette, label: "Brand Studio", sub: "Logo, boje, završni ekran" },
                  { href: "/archive", icon: Download, label: "Preuzimanja", sub: `${exported.length} gotovih datoteka` },
                ].map((s) => (
                  <Link key={s.href + s.label} href={s.href} className="flex items-center gap-3 rounded-xl p-2.5 -mx-2.5 hover:bg-sand/60 transition">
                    <span className="size-9 rounded-xl bg-sand grid place-items-center">
                      <s.icon className="size-4 text-gold" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium">{s.label}</span>
                      <span className="block text-xs text-muted">{s.sub}</span>
                    </span>
                    <ArrowRight className="size-4 text-muted" />
                  </Link>
                ))}
              </div>
            </div>

            {exported[0] && (
              <div className="card p-5">
                <div className="eyebrow mb-2">Zadnji export</div>
                <div className="text-sm font-medium">{exported[0].fileName}</div>
                <div className="text-xs text-muted">{relTime(exported[0].finishedAt ?? exported[0].createdAt)}</div>
                <a href={`/api/renders/${exported[0].id}/file?dl`} className="mt-3 inline-flex">
                  <Button size="sm" variant="secondary" icon={<Download className="size-4" />}>
                    Preuzmi
                  </Button>
                </a>
              </div>
            )}
          </aside>
        </div>
      )}
      <NewProjectDialog open={newOpen} onClose={() => setNewOpen(false)} />
    </div>
  );
}

function SectionTitle({ title, href, className }: { title: string; href: string; className?: string }) {
  return (
    <div className={cx("flex items-end justify-between mb-3", className)}>
      <h2 className="h-display text-[28px]">{title}</h2>
      <Link href={href} className="text-sm text-gold font-medium hover:underline">
        Prikaži sve
      </Link>
    </div>
  );
}
