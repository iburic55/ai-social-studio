"use client";
import Link from "next/link";
import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Film,
  ImageIcon,
  Loader2,
  Music,
  Palette,
  Plus,
  ScrollText,
  Trash2,
  Type,
  UploadCloud,
  Scissors,
  Video,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Badge, Button, ErrorBox, Field, Modal, Segmented, Spinner, Toggle, inputCls, useToast } from "@/components/ui";
import { CoverPreview, Player, useAssets } from "@/components/player";
import { CaptionsPanel } from "@/components/captions";
import { ExportDialog } from "@/components/export-dialog";
import { Thumb } from "@/components/thumbs";
import { api, mediaUrl, uploadFile, useApi } from "@/lib/client";
import { FORMATS, STYLES, TRANSITIONS, typeLabel } from "@/lib/catalog";
import { buildTimeline } from "@/lib/render/frame";
import type { Brand, CaptionSet, Clip, Content, Lang, Media, Project, RenderJob, SystemInfo, TextLayer } from "@/lib/types";
import { cx, fmtSec, uid } from "@/lib/util";

type Data = { content: Content; project: Project; media: Media[]; renders: RenderJob[] };
type Tab = "text" | "style" | "brand" | "music" | "cover" | "caption";
const TABS: { id: Tab; label: string; icon: typeof Type }[] = [
  { id: "text", label: "Tekst", icon: Type },
  { id: "style", label: "Stil", icon: Film },
  { id: "brand", label: "Logo", icon: Palette },
  { id: "music", label: "Glazba", icon: Music },
  { id: "cover", label: "Naslovnica", icon: ImageIcon },
  { id: "caption", label: "Opis", icon: ScrollText },
];

function Editor({ id }: { id: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const { data, setData, error, reload } = useApi<Data>(`/api/contents/${id}`);
  const { data: brandRes } = useApi<{ brand: Brand }>("/api/brand");
  const { data: sys } = useApi<SystemInfo>("/api/system");
  const [content, setContent] = useState<Content | null>(null);
  const [saving, setSaving] = useState<"idle" | "dirty" | "saving" | "saved" | "error">("idle");
  const [time, setTime] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) ?? "text");
  const [exportOpen, setExportOpen] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const dirty = useRef(false);
  const dragClip = useRef<string | null>(null);

  useEffect(() => {
    if (data && !content) setContent(data.content);
  }, [data, content]);
  useEffect(() => {
    if (params.get("new")) toast("Reel je pripremljen. Pregledajte ga, uredite i izvezite MP4.", "info");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const brand = brandRes?.brand ?? null;
  const mediaById = useMemo(() => new Map((data?.media ?? []).map((m) => [m.id, m])), [data]);
  const assetIds = useMemo(() => (content ? [...content.clips.map((c) => c.mediaId), ...(content.coverMediaId ? [content.coverMediaId] : [])] : []), [content]);
  const videoClips = useMemo(() => (content ? content.clips.filter((c) => mediaById.get(c.mediaId)?.kind === "video") : []), [content, mediaById]);
  const { assets, ready, videos } = useAssets(assetIds, brand, videoClips);
  const tl = useMemo(() => (content ? buildTimeline(content) : null), [content]);

  // ---------- autosave ----------
  const save = useCallback(async (c: Content) => {
    setSaving("saving");
    try {
      const { content: saved } = await api<{ content: Content }>(`/api/contents/${c.id}`, {
        method: "PATCH",
        json: {
          title: c.title,
          style: c.style,
          format: c.format,
          clips: c.clips,
          transition: c.transition,
          textLayers: c.textLayers,
          showLogo: c.showLogo,
          logoPosition: c.logoPosition,
          endScreen: c.endScreen,
          audioMediaId: c.audioMediaId ?? null,
          coverMediaId: c.coverMediaId,
          coverText: c.coverText ?? "",
          captions: c.captions,
        },
      });
      dirty.current = false;
      setSaving("saved");
      return saved;
    } catch (e) {
      setSaving("error");
      toast(e instanceof Error ? e.message : String(e), "err");
    }
  }, [toast]);
  useEffect(() => {
    if (!content || !dirty.current) return;
    setSaving("dirty");
    const t = setTimeout(() => void save(content), 700);
    return () => clearTimeout(t);
  }, [content, save]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const update = (patch: Partial<Content> | ((c: Content) => Partial<Content>)) => {
    dirty.current = true;
    setContent((c) => (c ? { ...c, ...(typeof patch === "function" ? patch(c) : patch) } : c));
  };
  const flush = async () => {
    if (content && dirty.current) await save(content);
  };

  if (error) return <div className="p-6"><ErrorBox error={error} onRetry={reload} /></div>;
  if (!data || !content || !brand || !tl)
    return (
      <div className="grid place-items-center h-screen">
        <Spinner />
      </div>
    );

  const project = data.project;
  const audio = data.media.filter((m) => m.kind === "audio");
  const selClip = content.clips.find((c) => c.id === sel) ?? null;
  const selIndex = selClip ? content.clips.indexOf(selClip) : -1;
  const selMedia = selClip ? mediaById.get(selClip.mediaId) : undefined;
  const selVideo = selMedia?.kind === "video";
  const srcDur = selMedia?.durationSec ?? 0;
  // a video clip can't run past the end of its footage
  const selMax = selVideo ? Math.max(0.6, Math.min(12, Math.floor((srcDur - (selClip?.trimStart ?? 0)) * 10) / 10)) : 8;

  // ---------- clip ops ----------
  const setClips = (clips: Clip[]) => update({ clips });
  const moveClip = (cid: string, to: number) => {
    const clips = content.clips.filter((c) => c.id !== cid);
    clips.splice(Math.max(0, Math.min(clips.length, to)), 0, content.clips.find((c) => c.id === cid)!);
    setClips(clips);
  };
  const removeClip = (cid: string) => {
    if (content.clips.length <= 1) return toast("Reel mora imati barem jedan kadar.", "err");
    setClips(content.clips.filter((c) => c.id !== cid));
    setSel(null);
  };
  const jumpTo = (cid: string) => {
    const seg = tl.segments[content.clips.findIndex((c) => c.id === cid)];
    if (seg) setTime(seg.start + 0.05);
    setSel(cid);
  };
  const addMedia = (ids: string[]) => {
    const base = content.clips.at(-1)?.duration ?? 2.5;
    setClips([
      ...content.clips,
      ...ids.map((mid) => {
        const m = mediaById.get(mid);
        if (m?.kind !== "video") return { id: uid("c_"), mediaId: mid, duration: base };
        const d = Math.round(Math.min(Math.max(0.6, (m.durationSec ?? 4) - 0.05), 4) * 10) / 10;
        return { id: uid("c_"), mediaId: mid, duration: d, trimStart: 0, audio: m.hasAudio !== false };
      }),
    ]);
    setPickOpen(false);
  };
  const patchClip = (cid: string, patch: Partial<Clip>) => setClips(content.clips.map((c) => (c.id === cid ? { ...c, ...patch } : c)));

  const onCaptions = (lang: Lang, c: CaptionSet) => update((x) => ({ captions: { ...x.captions, [lang]: c } }));

  return (
    <div className="min-h-screen flex flex-col bg-ivory">
      {/* top bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-line h-14 px-3 sm:px-5 flex items-center gap-2" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <button onClick={async () => (await flush(), router.push(`/projects/${project.id}`))} className="size-9 grid place-items-center rounded-xl hover:bg-sand" aria-label="Natrag">
          <ArrowLeft className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          <input value={content.title} onChange={(e) => update({ title: e.target.value })} className="w-full bg-transparent font-medium text-[15px] outline-none truncate focus:bg-sand/50 rounded px-1" aria-label="Naziv objave" />
          <div className="text-[11px] text-muted px-1 truncate">
            {typeLabel(content.type)} · {content.format} · {fmtSec(tl.total)} ·{" "}
            {saving === "saving" || saving === "dirty" ? (
              <span className="inline-flex items-center gap-1">
                <Loader2 className="size-3 animate-spin" /> spremam
              </span>
            ) : saving === "error" ? (
              <span className="text-danger">nije spremljeno</span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Check className="size-3" /> spremljeno
              </span>
            )}
          </div>
        </div>
        <span className="hidden sm:block">
          <Button variant="secondary" size="sm" icon={<ScrollText className="size-4" />} onClick={() => setTab("caption")}>
            Generiraj opis
          </Button>
        </span>
        <Button variant="gold" size="sm" icon={<Film className="size-4" />} onClick={() => setExportOpen(true)}>
          {content.type === "carousel" ? "Export" : "Export MP4"}
        </Button>
      </header>

      <div className="flex-1 grid lg:grid-cols-[1fr_400px]">
        {/* stage */}
        <div className="flex flex-col min-w-0">
          <div className="flex-1 px-4 pt-5 pb-3 bg-[radial-gradient(ellipse_at_top,#efe8dc,transparent_70%)]">
            <Player content={content} brand={brand} assets={assets} ready={ready} audioUrl={content.audioMediaId ? mediaUrl(content.audioMediaId, "original") : null} videos={videos} time={time} onTime={setTime} />
          </div>

          {/* timeline */}
          <div className="border-t border-line bg-white px-3 sm:px-5 py-3">
            <div className="flex items-center justify-between mb-2">
              <div className="text-[12px] text-muted">
                Vremenska linija · {content.clips.length} {content.clips.length === 1 ? "kadar" : content.clips.length < 5 ? "kadra" : "kadrova"} · povucite za promjenu redoslijeda
              </div>
              <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setPickOpen(true)}>
                Dodaj
              </Button>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-2 scrollbar-thin">
              {content.clips.map((c, i) => {
                const seg = tl.segments[i];
                const active = time >= seg.start && time < seg.end;
                return (
                  <div
                    key={c.id}
                    draggable
                    onDragStart={() => (dragClip.current = c.id)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragClip.current && dragClip.current !== c.id) moveClip(dragClip.current, i);
                      dragClip.current = null;
                    }}
                    onClick={() => jumpTo(c.id)}
                    className={cx("relative shrink-0 h-[84px] rounded-lg overflow-hidden cursor-pointer border-2 transition", sel === c.id ? "border-gold" : active ? "border-ink/40" : "border-transparent")}
                    style={{ width: Math.max(56, Math.min(150, c.duration * 30)) }}
                  >
                    <Thumb id={c.mediaId} className="w-full h-full" />
                    <span className="absolute top-1 left-1 text-[10px] bg-black/55 text-white rounded px-1">{i + 1}</span>
                    <span className="absolute bottom-1 right-1 text-[10px] bg-black/55 text-white rounded px-1 tabular-nums">{c.duration.toFixed(1)}s</span>
                    {mediaById.get(c.mediaId)?.kind === "video" && (
                      <span className="absolute bottom-1 left-1 inline-flex items-center gap-0.5 text-[9px] bg-gold text-white rounded px-1">
                        <Video className="size-2.5" /> video
                      </span>
                    )}
                  </div>
                );
              })}
              {content.endScreen && content.type !== "carousel" && (
                <div className="shrink-0 h-[84px] w-[70px] rounded-lg bg-ink text-gold-2 text-[10px] grid place-items-center text-center px-1">
                  Završni
                  <br />
                  ekran
                </div>
              )}
            </div>
            {selClip && (
              <div className="mt-2 rounded-xl bg-sand/60 p-3 flex flex-wrap items-center gap-3 animate-fade-up">
                <Thumb id={selClip.mediaId} className="size-10 rounded-md" />
                <div className="text-sm font-medium">
                  {selVideo ? "Video" : "Fotografija"} {selIndex + 1}
                </div>
                <label className="flex items-center gap-2 text-sm flex-1 min-w-[200px]" title="Trajanje na vremenskoj liniji">
                  <Clock className="size-4 text-muted" />
                  <input
                    type="range"
                    min={0.6}
                    max={selMax}
                    step={0.1}
                    value={Math.min(selClip.duration, selMax)}
                    onChange={(e) => patchClip(selClip.id, { duration: Number(e.target.value) })}
                    className="flex-1 accent-[#b8915a]"
                  />
                  <span className="tabular-nums w-10 text-right">{selClip.duration.toFixed(1)}s</span>
                </label>
                {selVideo && (
                  <div className="w-full flex flex-wrap items-center gap-3 order-last">
                    <label className="flex items-center gap-2 text-sm flex-1 min-w-[220px]" title="Od koje sekunde snimke kreće isječak">
                      <Scissors className="size-4 text-muted" />
                      <span className="text-xs text-muted whitespace-nowrap">Početak</span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, srcDur - 0.6)}
                        step={0.1}
                        value={selClip.trimStart ?? 0}
                        onChange={(e) => {
                          const trimStart = Number(e.target.value);
                          patchClip(selClip.id, { trimStart, duration: Math.max(0.6, Math.min(selClip.duration, srcDur - trimStart)) });
                          setTime((tl.segments[selIndex]?.start ?? 0) + 0.02);
                        }}
                        className="flex-1 accent-[#b8915a]"
                      />
                      <span className="tabular-nums text-xs text-muted whitespace-nowrap">
                        {(selClip.trimStart ?? 0).toFixed(1)}–{((selClip.trimStart ?? 0) + selClip.duration).toFixed(1)} s / {srcDur.toFixed(1)} s
                      </span>
                    </label>
                    {selMedia?.hasAudio !== false && (
                      <Button size="sm" variant={selClip.audio === false ? "secondary" : "primary"} icon={selClip.audio === false ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />} onClick={() => patchClip(selClip.id, { audio: selClip.audio === false })}>
                        {selClip.audio === false ? "Zvuk videa isključen" : "Zvuk videa uključen"}
                      </Button>
                    )}
                  </div>
                )}
                <div className="flex gap-1">
                  <Button size="sm" variant="secondary" onClick={() => moveClip(selClip.id, selIndex - 1)} disabled={selIndex === 0} aria-label="Pomakni lijevo" icon={<ChevronLeft className="size-4" />} />
                  <Button size="sm" variant="secondary" onClick={() => moveClip(selClip.id, selIndex + 1)} disabled={selIndex === content.clips.length - 1} aria-label="Pomakni desno" icon={<ChevronRight className="size-4" />} />
                  <Button size="sm" variant="secondary" onClick={() => update({ coverMediaId: selClip.mediaId })}>
                    Naslovnica
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => removeClip(selClip.id)} icon={<Trash2 className="size-4" />}>
                    Ukloni
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* side panel */}
        <aside className="border-l border-line bg-white flex flex-col lg:h-[calc(100vh-56px)] lg:sticky lg:top-14">
          <div className="flex overflow-x-auto border-b border-line scrollbar-thin">
            {TABS.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} className={cx("flex-1 min-w-[64px] flex flex-col items-center gap-1 py-2.5 text-[11.5px] border-b-2 transition", tab === t.id ? "border-gold text-ink" : "border-transparent text-muted hover:text-ink")}>
                <t.icon className="size-[18px]" />
                {t.label}
              </button>
            ))}
          </div>
          <div className="p-4 sm:p-5 overflow-y-auto flex-1">
            {tab === "text" && <TextPanel content={content} update={update} time={time} tl={tl} />}
            {tab === "style" && (
              <div className="space-y-6">
                <div>
                  <div className="text-[13px] font-medium mb-2">Stil</div>
                  <div className="grid grid-cols-2 gap-2">
                    {STYLES.map((s) => (
                      <button key={s.id} onClick={() => update({ style: s.id })} className={cx("flex items-center gap-2 rounded-xl border-2 p-2 text-left text-sm", content.style === s.id ? "border-ink" : "border-line")}>
                        <span className="size-7 rounded-lg shrink-0" style={{ background: `linear-gradient(135deg, ${s.swatch[0]}, ${s.swatch[1]})` }} />
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
                {content.type !== "beforeAfter" && content.type !== "carousel" && (
                  <div>
                    <div className="text-[13px] font-medium mb-2">Prijelazi</div>
                    <Segmented value={content.transition} onChange={(v) => update({ transition: v })} options={TRANSITIONS.map((t) => ({ id: t.id, label: t.label }))} />
                  </div>
                )}
                <div>
                  <div className="text-[13px] font-medium mb-2">Format</div>
                  <Segmented value={content.format} onChange={(v) => update({ format: v })} options={FORMATS.map((f) => ({ id: f.id, label: f.id }))} />
                </div>
                {content.type !== "carousel" && (
                  <div>
                    <div className="text-[13px] font-medium mb-2">Trajanje svih kadrova</div>
                    <div className="flex flex-wrap gap-2">
                      {[1.2, 1.8, 2.5, 3.2].map((d) => (
                        <Button key={d} size="sm" variant="secondary" onClick={() =>
                          setClips(
                            content.clips.map((c) => {
                              const m = mediaById.get(c.mediaId);
                              return { ...c, duration: m?.kind === "video" ? Math.max(0.6, Math.min(d, (m.durationSec ?? d) - (c.trimStart ?? 0))) : d };
                            }),
                          )
                        }>
                          {d}s
                        </Button>
                      ))}
                    </div>
                    <p className="text-xs text-muted mt-2">Ukupno: {fmtSec(tl.total)} (Instagram preporuka za Reels: 7–30 s).</p>
                  </div>
                )}
              </div>
            )}
            {tab === "brand" && (
              <div className="space-y-4">
                <Toggle checked={content.showLogo} onChange={(v) => update({ showLogo: v })} label="Prikaži logo na videu" />
                {content.showLogo && (
                  <Segmented
                    value={content.logoPosition}
                    onChange={(v) => update({ logoPosition: v })}
                    options={[
                      { id: "top-left", label: "Gore lijevo" },
                      { id: "top-right", label: "Gore desno" },
                      { id: "bottom-left", label: "Dolje lijevo" },
                      { id: "bottom-right", label: "Dolje desno" },
                    ]}
                  />
                )}
                <Toggle checked={content.endScreen} onChange={(v) => update({ endScreen: v })} label={content.type === "carousel" ? "Završni slajd s kontaktom" : "Završni ekran s kontaktom (2,8 s)"} />
                <div className="rounded-xl bg-sand/60 p-3 text-sm">
                  <div className="font-medium">{brand.studioName}</div>
                  <div className="text-muted text-xs mt-0.5">
                    {brand.logoKey ? "Logo je postavljen." : "Logo nije učitan — koristi se naziv studija."} {brand.website}
                  </div>
                  <Link href="/brand" className="text-gold text-xs font-medium mt-2 inline-block" onClick={() => void flush()}>
                    Uredi u Brand Studiju →
                  </Link>
                </div>
              </div>
            )}
            {tab === "music" && <MusicPanel content={content} audio={audio} projectId={project.id} update={update} onUploaded={reload} />}
            {tab === "cover" && (
              <div className="space-y-4">
                <CoverPreview content={content} brand={brand} assets={assets} ready={ready} className="w-40 mx-auto shadow-lg" />
                <Field label="Tekst na naslovnici">
                  <input className={inputCls} value={content.coverText ?? ""} maxLength={80} onChange={(e) => update({ coverText: e.target.value })} placeholder="npr. Obiteljska priča" />
                </Field>
                <div>
                  <div className="text-[13px] font-medium mb-2">Fotografija naslovnice</div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[...new Set(content.clips.map((c) => c.mediaId))].map((mid) => (
                      <button key={mid} onClick={() => update({ coverMediaId: mid })} className={cx("aspect-[4/5] rounded-md overflow-hidden", content.coverMediaId === mid && "ring-[3px] ring-gold")}>
                        <Thumb id={mid} className="w-full h-full" />
                      </button>
                    ))}
                  </div>
                </div>
                <a href={`/api/contents/${content.id}/cover`} onClick={() => void flush()}>
                  <Button variant="secondary" className="w-full">
                    Preuzmi naslovnicu (JPG)
                  </Button>
                </a>
              </div>
            )}
            {tab === "caption" && <CaptionsPanel content={content} sys={sys} onChange={onCaptions} onContent={(c) => (setContent(c), setData((d) => (d ? { ...d, content: c } : d)))} />}
          </div>
          <div className="border-t border-line p-3 sm:hidden">
            <Button variant="gold" className="w-full" icon={<Film className="size-4" />} onClick={() => setExportOpen(true)}>
              {content.type === "carousel" ? "Export slajdova" : "Export MP4"}
            </Button>
          </div>
        </aside>
      </div>

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        content={content}
        sys={sys}
        beforeStart={flush}
        onDone={(job) => {
          toast(content.type === "carousel" ? "ZIP je spreman za preuzimanje." : "MP4 je spreman za preuzimanje.");
          setData((d) => (d ? { ...d, renders: [job, ...d.renders] } : d));
          setContent((c) => (c ? { ...c, status: c.status === "draft" ? "ready" : c.status, lastRenderId: job.id } : c));
        }}
      />
      <PickMedia open={pickOpen} onClose={() => setPickOpen(false)} media={data.media.filter((m) => m.kind !== "audio")} onAdd={addMedia} />
    </div>
  );
}

function TextPanel({ content, update, time, tl }: { content: Content; update: (p: Partial<Content>) => void; time: number; tl: ReturnType<typeof buildTimeline> }) {
  const setLayer = (id: string, patch: Partial<TextLayer>) => update({ textLayers: content.textLayers.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const seg = tl.segments.find((s) => time >= s.start && time < s.end) ?? tl.segments[0];
  const add = () => {
    const start = seg ? seg.start + 0.1 : 0;
    update({
      textLayers: [...content.textLayers, { id: uid("t_"), text: "Novi tekst", start: Math.round(start * 10) / 10, end: Math.round(Math.min(tl.total, (seg?.end ?? 2.5) + 0.2) * 10) / 10, position: "center", size: "md", font: content.style === "modern" || content.style === "dynamic" || content.style === "trendy" || content.style === "minimal" ? "sans" : "serif" }],
    });
  };
  return (
    <div className="space-y-4">
      {content.textLayers.length === 0 && <p className="text-sm text-muted">Nema tekstualnih slojeva.</p>}
      {content.textLayers.map((l, i) => {
        const visible = time >= l.start && time < l.end;
        return (
          <div key={l.id} className={cx("rounded-2xl border p-3 space-y-3", visible ? "border-gold bg-gold-soft/30" : "border-line")}>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted">
                Tekst {i + 1} · {l.start.toFixed(1)}–{l.end.toFixed(1)} s {visible && <Badge tone="gold">vidljiv</Badge>}
              </span>
              <button onClick={() => update({ textLayers: content.textLayers.filter((x) => x.id !== l.id) })} className="text-muted hover:text-danger" aria-label="Obriši tekst">
                <Trash2 className="size-4" />
              </button>
            </div>
            <textarea className="w-full rounded-xl border border-line px-3 py-2 text-[15px] outline-none focus:border-gold resize-none" rows={2} maxLength={200} value={l.text} onChange={(e) => setLayer(l.id, { text: e.target.value })} />
            <div className="flex flex-wrap gap-2">
              <Segmented value={l.position} onChange={(v) => setLayer(l.id, { position: v })} options={[{ id: "top", label: "Gore" }, { id: "center", label: "Sredina" }, { id: "bottom", label: "Dolje" }]} />
              <Segmented value={l.size} onChange={(v) => setLayer(l.id, { size: v })} options={[{ id: "sm", label: "S" }, { id: "md", label: "M" }, { id: "lg", label: "L" }]} />
              <Segmented value={l.font} onChange={(v) => setLayer(l.id, { font: v })} options={[{ id: "serif", label: <span className="h-display text-[15px]">Serif</span> }, { id: "sans", label: "Sans" }]} />
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="flex items-center gap-2">
                Od
                <input type="number" min={0} max={tl.total} step={0.1} value={Math.round(l.start * 10) / 10} onChange={(e) => setLayer(l.id, { start: Math.max(0, Number(e.target.value)) })} className={inputCls + " !h-8 !text-sm"} />
              </label>
              <label className="flex items-center gap-2">
                Do
                <input type="number" min={0} max={tl.total} step={0.1} value={Math.round(l.end * 10) / 10} onChange={(e) => setLayer(l.id, { end: Math.max(0, Number(e.target.value)) })} className={inputCls + " !h-8 !text-sm"} />
              </label>
            </div>
            {seg && (
              <button className="text-xs text-gold font-medium" onClick={() => setLayer(l.id, { start: Math.round(seg.start * 10) / 10, end: Math.round(seg.end * 10) / 10 })}>
                Prikaži na trenutnom kadru ({seg.index + 1})
              </button>
            )}
          </div>
        );
      })}
      <Button variant="secondary" className="w-full" icon={<Plus className="size-4" />} onClick={add}>
        Dodaj tekst na trenutni kadar
      </Button>
    </div>
  );
}

function MusicPanel({ content, audio, projectId, update, onUploaded }: { content: Content; audio: Media[]; projectId: string; update: (p: Partial<Content>) => void; onUploaded: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const up = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try {
      const r = (await uploadFile(`/api/projects/${projectId}/media`, f, () => {})) as { media: Media };
      if (r.media.kind !== "audio") throw new Error("To nije zvučna datoteka.");
      update({ audioMediaId: r.media.id });
      onUploaded();
      toast("Glazba je dodana.");
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <p className="text-[12.5px] text-muted leading-relaxed">Koristite samo glazbu za koju imate licencu (npr. kupljenu u glazbenoj biblioteci). Glazba se u MP4 dodaje s blagim pojačavanjem na početku i stišavanjem na kraju. Ako video isječci imaju uključen vlastiti zvuk, glazba se automatski stišava ispod njih.</p>
      <button onClick={() => update({ audioMediaId: null })} className={cx("w-full flex items-center gap-3 rounded-xl border-2 p-3 text-left text-sm", !content.audioMediaId ? "border-ink" : "border-line")}>
        <span className="size-8 rounded-lg bg-sand grid place-items-center">—</span>
        Bez glazbe (izvoz bez zvuka)
      </button>
      {audio.map((a) => (
        <button key={a.id} onClick={() => update({ audioMediaId: a.id })} className={cx("w-full flex items-center gap-3 rounded-xl border-2 p-3 text-left text-sm", content.audioMediaId === a.id ? "border-ink" : "border-line")}>
          <span className="size-8 rounded-lg bg-gold-soft text-gold grid place-items-center">
            <Music className="size-4" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block truncate">{a.name}</span>
            <span className="block text-xs text-muted">{fmtSec(a.durationSec ?? 0)}</span>
          </span>
        </button>
      ))}
      <input ref={ref} type="file" accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,.mp3,.m4a,.wav" className="hidden" onChange={(e) => (up(e.target.files?.[0]), (e.target.value = ""))} />
      <Button variant="secondary" className="w-full" loading={busy} icon={<UploadCloud className="size-4" />} onClick={() => ref.current?.click()}>
        Učitaj vlastitu glazbu
      </Button>
      <p className="text-[11px] text-muted">Biblioteka licencirane glazbe: planirano za sljedeću verziju.</p>
    </div>
  );
}

function PickMedia({ open, onClose, media, onAdd }: { open: boolean; onClose: () => void; media: Media[]; onAdd: (ids: string[]) => void }) {
  const [sel, setSel] = useState<string[]>([]);
  useEffect(() => setSel([]), [open]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Dodaj fotografije ili video"
      wide
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Odustani
          </Button>
          <Button disabled={!sel.length} onClick={() => onAdd(sel)}>
            Dodaj {sel.length || ""}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
        {media.map((m) => {
          const i = sel.indexOf(m.id);
          return (
            <button key={m.id} onClick={() => setSel((s) => (s.includes(m.id) ? s.filter((x) => x !== m.id) : [...s, m.id]))} className={cx("relative aspect-[4/5] rounded-lg overflow-hidden", i >= 0 && "ring-[3px] ring-gold")}>
              <Thumb id={m.id} className="w-full h-full" />
              {i >= 0 && <span className="absolute top-1 left-1 size-5 rounded-full bg-gold text-white text-[10px] grid place-items-center">{i + 1}</span>}
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Suspense>
      <Editor id={id} />
    </Suspense>
  );
}
