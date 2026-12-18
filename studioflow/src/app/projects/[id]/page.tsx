"use client";
import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Download,
  Expand,
  GripVertical,
  Heart,
  ImagePlus,
  Loader2,
  Music,
  Pencil,
  Play,
  Sparkles,
  Trash2,
  UploadCloud,
  Video,
  Wand2,
  X,
} from "lucide-react";
import { Badge, Button, ErrorBox, Field, Modal, Segmented, Spinner, inputCls, textareaCls, useConfirm, useToast } from "@/components/ui";
import { Thumb } from "@/components/thumbs";
import { api, mediaUrl, uploadFile, useApi } from "@/lib/client";
import { CATEGORIES, catLabel, typeLabel } from "@/lib/catalog";
import type { Category, Content, Media, Project, SystemInfo } from "@/lib/types";
import { cx, fmtSec } from "@/lib/util";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/overview";

type Data = { project: Project; media: Media[]; contents: Content[] };
type UploadItem = { id: string; name: string; progress: number; status: "wait" | "up" | "done" | "err"; error?: string };

const ACCEPT = "image/jpeg,image/png,image/webp,video/mp4,video/quicktime,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,.jpg,.jpeg,.png,.webp,.mp4,.mov,.mp3,.m4a,.wav";

export default function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const toast = useToast();
  const { confirm, node: confirmNode } = useConfirm();
  const { data, setData, error, reload } = useApi<Data>(`/api/projects/${id}`);
  const { data: sys } = useApi<SystemInfo>("/api/system");
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState<"all" | "fav" | "sel" | "video">("all");
  const [sortMode, setSortMode] = useState(false);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [drag, setDrag] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [edit, setEdit] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const dragItem = useRef<string | null>(null);

  const visual = useMemo(() => (data?.media ?? []).filter((m) => m.kind !== "audio"), [data]);
  const audio = useMemo(() => (data?.media ?? []).filter((m) => m.kind === "audio"), [data]);
  const shown = visual.filter((m) => (filter === "fav" ? m.favorite : filter === "sel" ? selected.includes(m.id) : filter === "video" ? m.kind === "video" : true));

  // ---------- upload ----------
  const upload = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      const lim = sys?.limits ?? { photoMB: 40, videoMB: 300, audioMB: 30, perProject: 300 };
      const items: (UploadItem & { file: File })[] = files.map((f) => {
        const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
        const kind = ["jpg", "jpeg", "png", "webp"].includes(ext) ? "photo" : ["mp4", "mov"].includes(ext) ? "video" : ["mp3", "m4a", "wav"].includes(ext) ? "audio" : null;
        const max = kind === "photo" ? lim.photoMB : kind === "video" ? lim.videoMB : lim.audioMB;
        const error = !kind ? "Format nije podržan (JPG, PNG, WebP, MP4, MOV, MP3, M4A, WAV)" : f.size > max * 1048576 ? `Prevelika datoteka (najviše ${max} MB)` : undefined;
        return { id: Math.random().toString(36).slice(2), name: f.name, progress: 0, status: error ? "err" : "wait", error, file: f };
      });
      setUploads((u) => [...u.filter((x) => x.status !== "done"), ...items.map(({ file: _f, ...rest }) => (void _f, rest))]);
      const queue = items.filter((i) => i.status === "wait");
      let ok = 0;
      const set = (uid: string, patch: Partial<UploadItem>) => setUploads((u) => u.map((x) => (x.id === uid ? { ...x, ...patch } : x)));
      const worker = async () => {
        for (let it = queue.shift(); it; it = queue.shift()) {
          set(it.id, { status: "up" });
          try {
            const res = (await uploadFile(`/api/projects/${id}/media`, it.file, (p) => set(it.id, { progress: p }))) as { media: Media };
            set(it.id, { status: "done", progress: 1 });
            ok++;
            setData((d) => (d ? { ...d, media: [...d.media, res.media] } : d));
          } catch (e) {
            set(it.id, { status: "err", error: e instanceof Error ? e.message : String(e) });
          }
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      if (ok) toast(`Učitano ${ok} ${ok === 1 ? "datoteka" : "datoteka"}.`);
      await reload();
      setTimeout(() => setUploads((u) => u.filter((x) => x.status !== "done")), 2500);
    },
    [id, reload, setData, sys, toast],
  );

  useEffect(() => {
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes("Files")) {
        e.preventDefault();
        setDrag(true);
      }
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDrag(false);
    };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return;
      e.preventDefault();
      setDrag(false);
      void upload([...e.dataTransfer.files]);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [upload]);

  // ---------- actions ----------
  const toggle = (mid: string) => setSelected((s) => (s.includes(mid) ? s.filter((x) => x !== mid) : [...s, mid]));
  const patchMedia = async (m: Media, patch: Partial<Media>) => {
    setData((d) => (d ? { ...d, media: d.media.map((x) => (x.id === m.id ? { ...x, ...patch } : x)) } : d));
    try {
      await api(`/api/media/${m.id}`, { method: "PATCH", json: patch });
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
      reload();
    }
  };
  const deleteMedia = async (m: Media) => {
    if (!(await confirm("Obrisati datoteku?", `"${m.name}" bit će trajno obrisana (uključujući original).`))) return;
    try {
      await api(`/api/media/${m.id}`, { method: "DELETE" });
      setSelected((s) => s.filter((x) => x !== m.id));
      setLightbox(null);
      toast("Datoteka je obrisana.");
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    }
  };
  const saveOrder = async (order: string[]) => {
    setData((d) => (d ? { ...d, media: [...d.media].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) } : d));
    try {
      await api(`/api/projects/${id}`, { method: "PATCH", json: { mediaOrder: order } });
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    }
  };
  const move = (mid: string, to: number) => {
    const order = visual.map((m) => m.id).filter((x) => x !== mid);
    order.splice(Math.max(0, Math.min(order.length, to)), 0, mid);
    void saveOrder([...order, ...audio.map((a) => a.id)]);
  };
  const aiPick = () => {
    const n = Math.min(8, visual.length);
    const best = [...visual].sort((a, b) => (b.score?.total ?? 0) + (b.favorite ? 15 : 0) - ((a.score?.total ?? 0) + (a.favorite ? 15 : 0))).slice(0, n);
    // keep gallery order (story order), not score order
    setSelected(visual.filter((m) => best.includes(m)).map((m) => m.id));
    setFilter("all");
    toast(`Odabrano ${n} najkvalitetnijih fotografija (oštrina, ekspozicija, omiljene).`, "info");
  };
  const deleteProject = async () => {
    if (!(await confirm("Obrisati projekt?", "Projekt, sve fotografije (i originali), objave i exporti bit će trajno obrisani. Ova radnja se ne može poništiti.", "Obriši projekt"))) return;
    try {
      await api(`/api/projects/${id}`, { method: "DELETE" });
      toast("Projekt je obrisan.");
      router.push("/projects");
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    }
  };
  const create = () => {
    const ordered = visual.filter((m) => selected.includes(m.id)).map((m) => m.id);
    router.push(`/create?project=${id}&media=${ordered.join(",")}`);
  };

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data)
    return (
      <div className="grid place-items-center h-[60vh]">
        <Spinner />
      </div>
    );
  const { project, contents } = data;

  return (
    <div className="animate-fade-up pb-24">
      <Link href="/projects" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink mb-4">
        <ArrowLeft className="size-4" /> Projekti
      </Link>
      <div className="flex flex-col md:flex-row md:items-end gap-4 justify-between mb-6">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <Badge tone="gold">{catLabel(project.category)}</Badge>
            <span className="text-xs text-muted">
              {visual.length} fotografija/videa{audio.length ? ` · ${audio.length} glazba` : ""}
            </span>
          </div>
          <h1 className="h-display text-[34px] md:text-[44px] leading-tight break-words">{project.name}</h1>
          {project.notes && <p className="text-muted text-sm mt-1 max-w-2xl">{project.notes}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEdit(true)}>
            Uredi
          </Button>
          <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={deleteProject}>
            Obriši
          </Button>
          <Button variant="gold" icon={<UploadCloud className="size-4" />} onClick={() => fileRef.current?.click()}>
            Učitaj fotografije
          </Button>
        </div>
      </div>
      <input ref={fileRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => (upload([...(e.target.files ?? [])]), (e.target.value = ""))} />

      {uploads.length > 0 && (
        <div className="card p-4 mb-5 space-y-2">
          <div className="flex justify-between items-center">
            <div className="text-sm font-medium">
              Učitavanje {uploads.filter((u) => u.status === "done").length}/{uploads.length}
            </div>
            <button className="text-xs text-muted hover:text-ink" onClick={() => setUploads((u) => u.filter((x) => x.status === "up" || x.status === "wait"))}>
              Očisti
            </button>
          </div>
          <div className="max-h-48 overflow-y-auto space-y-1.5 scrollbar-thin">
            {uploads.map((u) => (
              <div key={u.id} className="flex items-center gap-3 text-[13px]">
                {u.status === "done" ? <CheckCircle2 className="size-4 text-success" /> : u.status === "err" ? <X className="size-4 text-danger" /> : <Loader2 className="size-4 animate-spin text-gold" />}
                <span className="truncate flex-1">{u.name}</span>
                {u.status === "err" ? <span className="text-danger text-xs truncate max-w-[55%]">{u.error}</span> : <span className="w-24 h-1.5 rounded-full bg-sand overflow-hidden"><span className="block h-full bg-gold transition-all" style={{ width: `${Math.round(u.progress * 100)}%` }} /></span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {visual.length === 0 ? (
        <button onClick={() => fileRef.current?.click()} className="w-full card border-dashed border-2 border-[#d9ccb6] hover:border-gold hover:bg-gold-soft/30 transition p-10 md:p-16 text-center">
          <UploadCloud className="size-10 text-gold mx-auto" />
          <div className="h-display text-3xl mt-3">Povucite fotografije ovdje</div>
          <p className="text-muted text-sm mt-1">ili kliknite za odabir · JPG, PNG, WebP do {sys?.limits.photoMB ?? 40} MB · MP4/MOV do {sys?.limits.videoMB ?? 300} MB</p>
          <p className="text-muted text-xs mt-3">Originali se spremaju netaknuti. Za video i pregled koriste se optimizirane kopije.</p>
        </button>
      ) : (
        <>
          {/* toolbar */}
          <div className="sticky top-14 lg:top-0 z-20 -mx-4 sm:mx-0 px-4 sm:px-0 py-3 bg-ivory/95 backdrop-blur flex flex-wrap items-center gap-2 justify-between">
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { id: "all", label: `Sve ${visual.length}` },
                { id: "fav", label: `Omiljene ${visual.filter((m) => m.favorite).length}` },
                { id: "sel", label: `Odabrane ${selected.length}` },
                ...(visual.some((m) => m.kind === "video") ? [{ id: "video" as const, label: "Video" }] : []),
              ]}
            />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" icon={<Wand2 className="size-4 text-gold" />} onClick={aiPick}>
                AI odabir najboljih
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(selected.length === visual.length ? [] : visual.map((m) => m.id))}>
                {selected.length === visual.length ? "Poništi odabir" : "Odaberi sve"}
              </Button>
              <Button size="sm" variant={sortMode ? "primary" : "secondary"} icon={<GripVertical className="size-4" />} onClick={() => setSortMode((s) => !s)}>
                {sortMode ? "Gotovo" : "Redoslijed"}
              </Button>
              <Button size="sm" variant="secondary" icon={<ImagePlus className="size-4" />} onClick={() => fileRef.current?.click()}>
                Dodaj
              </Button>
            </div>
          </div>
          {sortMode && <p className="text-xs text-muted mb-2">Povucite fotografije (ili koristite strelice) za promjenu redoslijeda. Redoslijed se sprema automatski i koristi kao priča Reela.</p>}

          {/* grid */}
          <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-1.5 sm:gap-2.5">
            {shown.map((m) => {
              const sel = selected.indexOf(m.id);
              const idx = visual.indexOf(m);
              return (
                <div
                  key={m.id}
                  draggable={sortMode}
                  onDragStart={() => (dragItem.current = m.id)}
                  onDragOver={(e) => sortMode && e.preventDefault()}
                  onDrop={(e) => {
                    if (!sortMode || !dragItem.current) return;
                    e.preventDefault();
                    e.stopPropagation();
                    move(dragItem.current, idx);
                    dragItem.current = null;
                  }}
                  className={cx("group relative aspect-[4/5] rounded-xl overflow-hidden bg-sand cursor-pointer select-none", sel >= 0 && "ring-[3px] ring-gold ring-offset-2 ring-offset-ivory", sortMode && "cursor-grab")}
                  onClick={() => (sortMode ? null : toggle(m.id))}
                >
                  <Thumb id={m.id} className="w-full h-full transition duration-300 group-hover:scale-[1.03]" />
                  <div className={cx("absolute inset-0 transition", sel >= 0 ? "bg-black/10" : "bg-black/0 group-hover:bg-black/15")} />
                  {!sortMode && (
                    <div className="absolute top-1.5 left-1.5">
                      {sel >= 0 ? (
                        <span className="size-6 rounded-full bg-gold text-white text-[11px] font-semibold grid place-items-center shadow">{sel + 1}</span>
                      ) : (
                        <Circle className="size-6 text-white/90 drop-shadow opacity-70 sm:opacity-0 group-hover:opacity-100" />
                      )}
                    </div>
                  )}
                  {sortMode && <span className="absolute top-1.5 left-1.5 size-6 rounded-full bg-ink/80 text-white text-[11px] grid place-items-center">{idx + 1}</span>}
                  <button
                    className={cx("absolute top-1 right-1 size-8 grid place-items-center rounded-full transition", m.favorite ? "text-[#f3d08f]" : "text-white/90 opacity-70 sm:opacity-0 group-hover:opacity-100")}
                    onClick={(e) => (e.stopPropagation(), patchMedia(m, { favorite: !m.favorite }))}
                    aria-label="Omiljena"
                  >
                    <Heart className="size-[18px] drop-shadow" fill={m.favorite ? "currentColor" : "none"} />
                  </button>
                  {m.kind === "video" && (
                    <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-1 rounded-md bg-black/60 text-white text-[10.5px] px-1.5 py-0.5">
                      <Video className="size-3" /> {fmtSec(m.durationSec ?? 0)}
                    </span>
                  )}
                  {m.demo && <span className="absolute bottom-1.5 left-1.5 rounded bg-black/50 text-white text-[9px] px-1 uppercase tracking-wide">demo</span>}
                  {sortMode ? (
                    <div className="absolute bottom-1 right-1 flex gap-1">
                      <button className="size-7 rounded-lg bg-white/90 grid place-items-center" onClick={(e) => (e.stopPropagation(), move(m.id, idx - 1))} aria-label="Ranije">
                        <ArrowUp className="size-3.5 -rotate-90 sm:rotate-0" />
                      </button>
                      <button className="size-7 rounded-lg bg-white/90 grid place-items-center" onClick={(e) => (e.stopPropagation(), move(m.id, idx + 1))} aria-label="Kasnije">
                        <ArrowDown className="size-3.5 -rotate-90 sm:rotate-0" />
                      </button>
                    </div>
                  ) : (
                    <button className="absolute bottom-1 right-1 size-8 grid place-items-center rounded-lg bg-black/40 text-white opacity-80 sm:opacity-0 group-hover:opacity-100 transition" onClick={(e) => (e.stopPropagation(), setLightbox(visual.indexOf(m)))} aria-label="Pregled">
                      <Expand className="size-4" />
                    </button>
                  )}
                  {m.score && !sortMode && <span className="hidden sm:block absolute bottom-2 left-1/2 -translate-x-1/2 text-[10px] text-white/90 opacity-0 group-hover:opacity-100 drop-shadow">Kvaliteta {m.score.total}</span>}
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* audio */}
      <section className="mt-10">
        <div className="flex items-end justify-between mb-3">
          <div>
            <h2 className="h-display text-[26px]">Glazba za Reels</h2>
            <p className="text-xs text-muted">Učitajte samo glazbu za koju imate licencu (MP3, M4A, WAV). Bez glazbe video se izvozi bez zvuka (osim zvuka iz video isječaka, ako ga uključite).</p>
          </div>
          <Button size="sm" variant="secondary" icon={<Music className="size-4" />} onClick={() => fileRef.current?.click()}>
            Dodaj glazbu
          </Button>
        </div>
        {audio.length > 0 && (
          <div className="card divide-y divide-line">
            {audio.map((a) => (
              <div key={a.id} className="flex items-center gap-3 p-3">
                <Music className="size-4 text-gold" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm truncate">{a.name}</div>
                  <div className="text-xs text-muted">{fmtSec(a.durationSec ?? 0)}</div>
                </div>
                <audio controls preload="none" src={mediaUrl(a.id, "original")} className="h-8 max-w-[220px] hidden sm:block" />
                <button className="size-8 grid place-items-center rounded-lg hover:bg-sand text-muted hover:text-danger" onClick={() => deleteMedia(a)} aria-label="Obriši">
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* contents of this project */}
      {contents.length > 0 && (
        <section className="mt-10">
          <h2 className="h-display text-[26px] mb-3">Objave iz ovog projekta</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            {contents.map((c) => (
              <Link key={c.id} href={`/editor/${c.id}`} className="group">
                <div className="relative aspect-[9/16] rounded-xl overflow-hidden">
                  <Thumb id={c.coverMediaId ?? c.clips[0]?.mediaId} className="w-full h-full" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent" />
                  <Badge tone={STATUS_TONE[c.status]} className="absolute top-2 left-2">
                    {STATUS_LABEL[c.status]}
                  </Badge>
                  <div className="absolute bottom-2 inset-x-2 text-white text-[11px] font-medium">
                    {typeLabel(c.type)} · {c.format}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* sticky selection bar */}
      {selected.length > 0 && !sortMode && (
        <div className="fixed z-40 left-1/2 -translate-x-1/2 bottom-20 lg:bottom-6 lg:ml-[124px] w-[min(94vw,640px)] bg-ink text-ivory rounded-2xl shadow-2xl px-4 py-3 flex items-center gap-3 animate-fade-up">
          <div className="flex -space-x-3">
            {selected.slice(0, 4).map((s) => (
              <Thumb key={s} id={s} className="size-9 rounded-lg border-2 border-ink" />
            ))}
          </div>
          <div className="flex-1 text-sm">
            <span className="font-semibold">{selected.length}</span> odabrano
            <span className="hidden sm:inline text-[#a59a8b]"> · preporuka 5–15 za Reel</span>
          </div>
          <button className="text-[#a59a8b] hover:text-white text-sm px-2" onClick={() => setSelected([])}>
            Poništi
          </button>
          <Button variant="gold" icon={<Sparkles className="size-4" />} onClick={create}>
            Kreiraj sadržaj
          </Button>
        </div>
      )}

      {drag && (
        <div className="fixed inset-0 z-50 bg-ink/70 backdrop-blur-sm grid place-items-center pointer-events-none">
          <div className="text-center text-ivory">
            <UploadCloud className="size-14 mx-auto text-gold-2" />
            <div className="h-display text-4xl mt-3">Ispustite za upload</div>
          </div>
        </div>
      )}

      {lightbox !== null && visual[lightbox] && (
        <Lightbox
          media={visual[lightbox]}
          index={lightbox}
          total={visual.length}
          selected={selected.includes(visual[lightbox].id)}
          onClose={() => setLightbox(null)}
          onNav={(d) => setLightbox((i) => (i === null ? null : (i + d + visual.length) % visual.length))}
          onToggle={() => toggle(visual[lightbox].id)}
          onFav={() => patchMedia(visual[lightbox], { favorite: !visual[lightbox].favorite })}
          onDelete={() => deleteMedia(visual[lightbox])}
        />
      )}
      {edit && <EditProject project={project} onClose={() => setEdit(false)} onSaved={(p) => (setData((d) => (d ? { ...d, project: p } : d)), setEdit(false))} />}
      {confirmNode}
    </div>
  );
}

function Lightbox({ media, index, total, selected, onClose, onNav, onToggle, onFav, onDelete }: { media: Media; index: number; total: number; selected: boolean; onClose: () => void; onNav: (d: number) => void; onToggle: () => void; onFav: () => void; onDelete: () => void }) {
  const [playVideo, setPlayVideo] = useState(false);
  useEffect(() => setPlayVideo(false), [media.id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") onNav(1);
      if (e.key === "ArrowLeft") onNav(-1);
      if (e.key === " ") (e.preventDefault(), onToggle());
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose, onNav, onToggle]);
  const touch = useRef<number | null>(null);
  return (
    <div
      className="fixed inset-0 z-50 bg-[#0d0b09] text-ivory flex flex-col"
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touch.current === null) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        if (Math.abs(dx) > 50) onNav(dx < 0 ? 1 : -1);
        touch.current = null;
      }}
    >
      <div className="flex items-center justify-between p-3 sm:p-4" style={{ paddingTop: "max(12px, env(safe-area-inset-top))" }}>
        <div className="text-sm text-[#a59a8b] truncate">
          {index + 1} / {total} · {media.name}
        </div>
        <button onClick={onClose} className="size-10 grid place-items-center rounded-full hover:bg-white/10" aria-label="Zatvori">
          <X className="size-5" />
        </button>
      </div>
      <div className="flex-1 relative grid place-items-center min-h-0 px-2 sm:px-16">
        {media.kind === "video" && playVideo ? (
          <video src={mediaUrl(media.id, "preview")} controls autoPlay playsInline className="max-h-full max-w-full rounded" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={mediaUrl(media.id, "work")} alt={media.name} className="max-h-full max-w-full object-contain rounded" />
        )}
        {media.kind === "video" && !playVideo && (
          <button onClick={() => setPlayVideo(true)} className="absolute size-16 rounded-full bg-white/90 text-ink grid place-items-center">
            <Play className="size-7 ml-1" />
          </button>
        )}
        <button onClick={() => onNav(-1)} className="hidden sm:grid absolute left-3 size-12 place-items-center rounded-full hover:bg-white/10" aria-label="Prethodna">
          <ChevronLeft className="size-7" />
        </button>
        <button onClick={() => onNav(1)} className="hidden sm:grid absolute right-3 size-12 place-items-center rounded-full hover:bg-white/10" aria-label="Sljedeća">
          <ChevronRight className="size-7" />
        </button>
      </div>
      <div className="p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        <div className="text-xs text-[#a59a8b] space-x-3">
          <span>
            {media.width}×{media.height}
          </span>
          <span>{(media.size / 1048576).toFixed(1)} MB</span>
          {media.score && (
            <span title="Lokalna analiza: oštrina i ekspozicija">
              Oštrina {media.score.sharpness} · Ekspozicija {media.score.exposure}
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant={selected ? "gold" : "secondary"} onClick={onToggle} icon={selected ? <CheckCircle2 className="size-4" /> : <Circle className="size-4" />}>
            {selected ? "Odabrano" : "Odaberi"}
          </Button>
          <Button size="sm" variant="secondary" onClick={onFav} icon={<Heart className="size-4" fill={media.favorite ? "currentColor" : "none"} />}>
            Omiljena
          </Button>
          <a href={`${mediaUrl(media.id, "original")}&dl`}>
            <Button size="sm" variant="secondary" icon={<Download className="size-4" />}>
              Original
            </Button>
          </a>
          <Button size="sm" variant="danger" onClick={onDelete} icon={<Trash2 className="size-4" />} aria-label="Obriši" />
        </div>
      </div>
    </div>
  );
}

function EditProject({ project, onClose, onSaved }: { project: Project; onClose: () => void; onSaved: (p: Project) => void }) {
  const [name, setName] = useState(project.name);
  const [category, setCategory] = useState<Category>(project.category);
  const [notes, setNotes] = useState(project.notes ?? "");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const save = async () => {
    setBusy(true);
    try {
      const { project: p } = await api<{ project: Project }>(`/api/projects/${project.id}`, { method: "PATCH", json: { name, category, notes } });
      toast("Projekt je spremljen.");
      onSaved(p);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Uredi projekt"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Odustani
          </Button>
          <Button onClick={save} loading={busy}>
            Spremi
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Naziv">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Kategorija">
          <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Bilješke za AI opise">
          <textarea className={textareaCls} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
