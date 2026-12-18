"use client";
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileArchive, Film, ImageDown } from "lucide-react";
import type { Content, RenderJob, SystemInfo } from "@/lib/types";
import { api } from "@/lib/client";
import { formatDims, QUALITY_LONG } from "@/lib/catalog";
import { buildTimeline } from "@/lib/render/frame";
import { fmtSec } from "@/lib/util";
import { Button, Modal, Segmented } from "./ui";

export function ExportDialog({ open, onClose, content, sys, beforeStart, onDone }: { open: boolean; onClose: () => void; content: Content; sys: SystemInfo | null; beforeStart: () => Promise<void>; onDone: (job: RenderJob) => void }) {
  const [quality, setQuality] = useState<RenderJob["quality"]>("1080p");
  const [job, setJob] = useState<RenderJob | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const zip = content.type === "carousel";
  const dims = formatDims(content.format, zip ? 1350 : QUALITY_LONG[quality]);
  const dur = buildTimeline(content).total;

  useEffect(() => {
    if (!open) {
      if (poll.current) clearInterval(poll.current);
      setJob(null);
      setErr(null);
    }
  }, [open]);
  useEffect(() => () => void (poll.current && clearInterval(poll.current)), []);

  const start = async () => {
    setErr(null);
    setStarting(true);
    try {
      await beforeStart(); // make sure the latest edits are saved
      const { job } = await api<{ job: RenderJob }>("/api/renders", { method: "POST", json: { contentId: content.id, quality } });
      setJob(job);
      poll.current = setInterval(async () => {
        try {
          const { job: j } = await api<{ job: RenderJob }>(`/api/renders/${job.id}`);
          setJob(j);
          if (j.status === "done" || j.status === "error") {
            clearInterval(poll.current!);
            if (j.status === "done") onDone(j);
            else setErr(j.error ?? "Export nije uspio.");
          }
        } catch {
          /* transient — keep polling */
        }
      }, 1000);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setStarting(false);
    }
  };

  const running = job && (job.status === "queued" || job.status === "running");
  const done = job?.status === "done";

  return (
    <Modal open={open} onClose={onClose} title={zip ? "Export carousela" : "Export MP4"} wide={done && !zip}>
      {!job && (
        <div className="space-y-5">
          <div className="rounded-2xl bg-sand/60 p-4 text-sm space-y-1.5">
            <div className="flex justify-between">
              <span className="text-muted">Format</span>
              <b>
                {content.format} · {dims.w}×{dims.h}
              </b>
            </div>
            {!zip && (
              <div className="flex justify-between">
                <span className="text-muted">Trajanje</span>
                <b>{fmtSec(dur)} · 30 fps · H.264</b>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted">{zip ? "Slajdovi" : "Fotografije"}</span>
              <b>{content.clips.length + (zip && content.endScreen ? 1 : 0)}</b>
            </div>
            {!zip && (
              <div className="flex justify-between">
                <span className="text-muted">Zvuk</span>
                <b>{content.audioMediaId ? "Vaša glazba" : "Bez glazbe"}</b>
              </div>
            )}
          </div>
          {!zip && (
            <div>
              <div className="text-[13px] font-medium mb-2">Kvaliteta</div>
              <Segmented
                value={quality}
                onChange={setQuality}
                options={[
                  { id: "1080p", label: "1080p · za Instagram" },
                  { id: "720p", label: "720p · brži pregled" },
                ]}
              />
            </div>
          )}
          {!zip && sys && !sys.ffmpeg && (
            <div className="rounded-xl bg-[#fdf1ee] text-danger text-sm p-3 flex gap-2">
              <AlertTriangle className="size-4 shrink-0 mt-0.5" /> FFmpeg nije dostupan na serveru. Pogledajte README.
            </div>
          )}
          {err && <div className="rounded-xl bg-[#fdf1ee] text-danger text-sm p-3">{err}</div>}
          <Button variant="gold" size="lg" className="w-full" loading={starting} onClick={start} icon={zip ? <FileArchive className="size-5" /> : <Film className="size-5" />}>
            {zip ? "Izradi PNG slajdove (ZIP)" : "Renderiraj MP4"}
          </Button>
          <p className="text-xs text-muted text-center">Renderiranje se odvija na serveru u pozadini — originalne fotografije se ne mijenjaju.</p>
        </div>
      )}

      {running && (
        <div className="py-6 text-center">
          <div className="h-display text-3xl">{job!.status === "queued" ? "U redu čekanja…" : "Renderiram…"}</div>
          <div className="mt-5 h-2.5 rounded-full bg-sand overflow-hidden">
            <div className="h-full bg-gold transition-all duration-700" style={{ width: `${Math.max(3, Math.round(job!.progress * 100))}%` }} />
          </div>
          <div className="text-sm text-muted mt-2 tabular-nums">{Math.round(job!.progress * 100)} %</div>
          <p className="text-xs text-muted mt-4">Možete zatvoriti ovaj prozor — export nastavlja u pozadini i bit će u Arhivi.</p>
        </div>
      )}

      {job?.status === "error" && (
        <div className="space-y-4">
          <div className="rounded-xl bg-[#fdf1ee] text-danger text-sm p-3 flex gap-2">
            <AlertTriangle className="size-4 shrink-0 mt-0.5" />
            {err}
          </div>
          <Button onClick={() => (setJob(null), setErr(null))}>Pokušaj ponovno</Button>
        </div>
      )}

      {done && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-success text-sm font-medium">
            <CheckCircle2 className="size-5" /> Gotovo · {((job!.size ?? 0) / 1048576).toFixed(1)} MB
          </div>
          {!zip && (
            <div className="flex justify-center bg-ink rounded-2xl p-3">
              <video src={`/api/renders/${job!.id}/file`} controls autoPlay playsInline className="max-h-[56vh] rounded-xl" />
            </div>
          )}
          <div className="flex flex-col sm:flex-row gap-2">
            <a href={`/api/renders/${job!.id}/file?dl`} className="flex-1">
              <Button variant="gold" size="lg" className="w-full" icon={<Download className="size-5" />}>
                Preuzmi {zip ? "ZIP" : "MP4"}
              </Button>
            </a>
            {!zip && (
              <a href={`/api/contents/${content.id}/cover`} className="flex-1">
                <Button variant="secondary" size="lg" className="w-full" icon={<ImageDown className="size-5" />}>
                  Preuzmi naslovnicu
                </Button>
              </a>
            )}
          </div>
          <p className="text-xs text-muted">Na iPhoneu: otvorite video → Podijeli → Spremi video, zatim ga objavite na Instagramu.</p>
        </div>
      )}
    </Modal>
  );
}
