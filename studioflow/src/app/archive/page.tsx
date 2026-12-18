"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Archive, Download, Loader2, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { Badge, Button, Empty, ErrorBox, PageHeader, Segmented, Spinner, useConfirm, useToast } from "@/components/ui";
import { Thumb } from "@/components/thumbs";
import { api, useApi } from "@/lib/client";
import { CONTENT_TYPES, catLabel, styleLabel, typeLabel } from "@/lib/catalog";
import { STATUS_LABEL, STATUS_TONE, type Overview } from "@/lib/overview";
import type { Content, ContentStatus, RenderJob } from "@/lib/types";
import { relTime } from "@/lib/util";

export default function ArchivePage() {
  const { data, error, reload, setData } = useApi<Overview>("/api/overview");
  const [type, setType] = useState<string>("all");
  const [view, setView] = useState<"posts" | "projects">("posts");
  const { confirm, node } = useConfirm();
  const toast = useToast();

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Spinner />;
  const list = data.contents.filter((c) => type === "all" || c.type === type);
  const lastDone = (c: Content) => data.renders.find((r) => r.contentId === c.id && r.status === "done");

  const remove = async (c: Content) => {
    if (!(await confirm("Obrisati objavu?", `"${c.title}" i svi njezini exporti bit će obrisani. Fotografije u projektu ostaju.`))) return;
    try {
      await api(`/api/contents/${c.id}`, { method: "DELETE" });
      toast("Objava je obrisana.");
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    }
  };
  const setStatus = async (c: Content, status: ContentStatus) => {
    setData((d) => (d ? { ...d, contents: d.contents.map((x) => (x.id === c.id ? { ...x, status } : x)) } : d));
    await api(`/api/contents/${c.id}`, { method: "PATCH", json: { status } }).catch((e) => toast(e.message, "err"));
  };

  return (
    <div className="animate-fade-up">
      <PageHeader eyebrow="Arhiva" title="Sve izrađene objave" subtitle="Pregled, uređivanje, ponovni export i preuzimanje svih Reelsa, Storyja, carousela i promotivnih videa." />
      <div className="flex flex-wrap gap-3 mb-6">
        <Segmented value={view} onChange={setView} options={[{ id: "posts", label: `Objave ${data.contents.length}` }, { id: "projects", label: `Projekti ${data.projects.length}` }]} />
        {view === "posts" && <Segmented value={type} onChange={setType} options={[{ id: "all", label: "Sve" }, ...CONTENT_TYPES.map((t) => ({ id: t.id, label: t.label.replace("Instagram carousel", "Carousel").replace("Instagram ", "") }))]} />}
      </div>

      {view === "projects" ? (
        <div className="card divide-y divide-line">
          {data.projects.map((p) => (
            <Link key={p.id} href={`/projects/${p.id}`} className="flex items-center gap-4 p-3 hover:bg-sand/40">
              <Thumb id={data.thumbs[p.id]} className="size-14 rounded-xl" />
              <div className="flex-1 min-w-0">
                <div className="font-medium truncate">{p.name}</div>
                <div className="text-xs text-muted">
                  {catLabel(p.category)} · {data.counts[p.id]?.photos ?? 0} fotografija · {data.contents.filter((c) => c.projectId === p.id).length} objava
                </div>
              </div>
              <span className="text-xs text-muted hidden sm:block">{relTime(p.updatedAt)}</span>
            </Link>
          ))}
          {!data.projects.length && <div className="p-6 text-sm text-muted">Nema projekata.</div>}
        </div>
      ) : list.length === 0 ? (
        <Empty icon={<Archive className="size-6" />} title="Arhiva je prazna" text="Objave kreirane u AI Creatoru pojavit će se ovdje." action={<Link href="/create"><Button>Otvori AI Creator</Button></Link>} />
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {list.map((c) => (
            <ArchiveCard key={c.id} c={c} project={data.projects.find((p) => p.id === c.projectId)?.name ?? ""} done={lastDone(c)} onDelete={() => remove(c)} onStatus={(s) => setStatus(c, s)} onRendered={reload} />
          ))}
        </div>
      )}
      {node}
    </div>
  );
}

function ArchiveCard({ c, project, done, onDelete, onStatus, onRendered }: { c: Content; project: string; done?: RenderJob; onDelete: () => void; onStatus: (s: ContentStatus) => void; onRendered: () => void }) {
  const [job, setJob] = useState<RenderJob | null>(null);
  const toast = useToast();
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => void (timer.current && clearInterval(timer.current)), []);
  const rerender = async () => {
    try {
      const { job } = await api<{ job: RenderJob }>("/api/renders", { method: "POST", json: { contentId: c.id, quality: "1080p" } });
      setJob(job);
      timer.current = setInterval(async () => {
        const { job: j } = await api<{ job: RenderJob }>(`/api/renders/${job.id}`);
        setJob(j);
        if (j.status === "done" || j.status === "error") {
          clearInterval(timer.current!);
          if (j.status === "error") toast(j.error ?? "Export nije uspio", "err");
          else (toast("Export je gotov."), onRendered());
          setJob(null);
        }
      }, 1200);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    }
  };
  return (
    <div className="card overflow-hidden flex">
      <Link href={`/editor/${c.id}`} className="w-28 sm:w-32 shrink-0 relative">
        <Thumb id={c.coverMediaId ?? c.clips[0]?.mediaId} className="absolute inset-0 w-full h-full" />
      </Link>
      <div className="p-4 flex-1 min-w-0 flex flex-col">
        <div className="flex items-center gap-2 mb-1">
          <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABEL[c.status]}</Badge>
          <span className="text-[11px] text-muted">{relTime(c.updatedAt)}</span>
        </div>
        <Link href={`/editor/${c.id}`} className="font-medium leading-snug line-clamp-2 hover:underline">
          {c.title}
        </Link>
        <div className="text-xs text-muted mt-1 truncate">
          {typeLabel(c.type)} · {c.format} · {styleLabel(c.style)} · {c.clips.length} fot.
        </div>
        <div className="text-xs text-muted truncate">{project}</div>
        <select value={c.status} onChange={(e) => onStatus(e.target.value as ContentStatus)} className="mt-2 text-xs border border-line rounded-lg px-2 py-1 w-fit bg-white">
          {Object.entries(STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap gap-1.5 mt-auto pt-3">
          {done && (
            <a href={`/api/renders/${done.id}/file?dl`}>
              <Button size="sm" variant="gold" icon={<Download className="size-3.5" />}>
                {done.kind === "zip" ? "ZIP" : "MP4"}
              </Button>
            </a>
          )}
          <Link href={`/editor/${c.id}`}>
            <Button size="sm" variant="secondary" icon={<Pencil className="size-3.5" />}>
              Uredi
            </Button>
          </Link>
          <Button size="sm" variant="secondary" onClick={rerender} disabled={!!job} icon={job ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}>
            {job ? `${Math.round(job.progress * 100)}%` : "Export"}
          </Button>
          <Button size="sm" variant="ghost" onClick={onDelete} aria-label="Obriši" icon={<Trash2 className="size-3.5 text-danger" />} />
        </div>
      </div>
    </div>
  );
}
