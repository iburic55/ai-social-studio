"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import type { Brand, Clip, Content } from "@/lib/types";
import { activeClips, buildTimeline, drawCoverImage, drawFrame, type Assets, type Img, type Timeline } from "@/lib/render/frame";
import { formatDims } from "@/lib/catalog";
import { mediaUrl } from "@/lib/client";
import { fmtSec, cx } from "@/lib/util";

const imgCache = new Map<string, Promise<HTMLImageElement>>();
function loadImg(url: string) {
  let p = imgCache.get(url);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const i = new Image();
      i.decoding = "async";
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error(url));
      i.src = url;
    });
    imgCache.set(url, p);
  }
  return p;
}

let grain: HTMLCanvasElement | null = null;
function grainTile() {
  if (grain) return grain;
  grain = document.createElement("canvas");
  grain.width = grain.height = 160;
  const ctx = grain.getContext("2d")!;
  const id = ctx.createImageData(160, 160);
  for (let i = 0; i < id.data.length; i += 4) {
    const v = 128 + (Math.random() - 0.5) * 120;
    id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
    id.data[i + 3] = 255;
  }
  ctx.putImageData(id, 0, 0);
  return grain;
}

/**
 * Loads what the shared renderer needs in the browser: derived images, logo, and one
 * <video> element per moving video clip (light H.264 preview copy of the upload).
 */
export function useAssets(mediaIds: string[], brand: Brand | null, videoClips: Clip[] = []) {
  const [assets, setAssets] = useState<Assets>({ images: new Map(), logo: null, grain: null });
  const [ready, setReady] = useState(false);
  const videosRef = useRef(new Map<string, HTMLVideoElement>());
  const key = mediaIds.join(",") + "|" + (brand?.logoKey ? brand.logoVersion : "none");
  const vkey = videoClips.map((c) => c.id + ":" + c.mediaId).join(",");

  // video elements: keyed by clip id (the same video can appear twice with different trims)
  useEffect(() => {
    const map = videosRef.current;
    const wanted = new Map(videoClips.map((c) => [c.id, c.mediaId]));
    for (const [cid, v] of map)
      if (wanted.get(cid) !== v.dataset.media) {
        v.pause();
        v.removeAttribute("src");
        v.load();
        map.delete(cid);
      }
    for (const [cid, mid] of wanted) {
      if (map.has(cid)) continue;
      const v = document.createElement("video");
      v.dataset.media = mid;
      v.preload = "auto";
      v.playsInline = true;
      v.muted = true;
      v.src = mediaUrl(mid, "preview");
      map.set(cid, v);
    }
    setAssets((a) => ({ ...a, video: videoSource(map) }));
  }, [vkey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(
    () => () => {
      for (const v of videosRef.current.values()) v.pause();
    },
    [],
  );

  useEffect(() => {
    let alive = true;
    setReady(false);
    (async () => {
      const images = new Map<string, Img>();
      await Promise.all(
        [...new Set(mediaIds)].map(async (id) => {
          try {
            images.set(id, (await loadImg(mediaUrl(id, "work"))) as Img);
          } catch {
            /* missing image → placeholder */
          }
        }),
      );
      let logo: Img | null = null;
      if (brand?.logoKey) logo = (await loadImg(`/api/brand/logo?v=${brand.logoVersion ?? 0}`).catch(() => null)) as Img | null;
      await document.fonts?.ready;
      if (alive) {
        setAssets((a) => ({ ...a, images, logo, grain: grainTile() as unknown as Img }));
        setReady(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { assets, ready, videos: videosRef.current };
}

function videoSource(map: Map<string, HTMLVideoElement>) {
  return (clip: Clip) => {
    const v = map.get(clip.id);
    if (!v || v.readyState < 2 || !v.videoWidth) return null; // not decoded yet → poster image
    return Object.assign(v, { width: v.videoWidth, height: v.videoHeight }) as unknown as Img;
  };
}

/** Keep each clip's <video> at the time the timeline expects (play while playing, seek while scrubbing). */
function syncVideos(videos: Map<string, HTMLVideoElement>, content: Content, tl: Timeline, t: number, playing: boolean) {
  const act = activeClips(content, t, tl);
  const current = act[0]?.clip.id;
  for (const [cid, v] of videos) {
    const a = act.find((x) => x.clip.id === cid);
    if (!a) {
      if (!v.paused) v.pause();
      continue;
    }
    v.muted = a.clip.audio === false;
    const live = playing && cid === current; // the incoming clip of a transition waits on its first frame
    if (live) {
      if (Math.abs(v.currentTime - a.sourceTime) > 0.3) v.currentTime = a.sourceTime;
      if (v.paused) void v.play().catch(() => undefined);
    } else {
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - a.sourceTime) > 0.04) v.currentTime = a.sourceTime;
    }
  }
}

export function Player({
  content,
  brand,
  assets,
  ready,
  audioUrl,
  videos,
  time,
  onTime,
  className,
}: {
  content: Content;
  brand: Brand;
  assets: Assets;
  ready: boolean;
  audioUrl?: string | null;
  videos?: Map<string, HTMLVideoElement>;
  time: number;
  onTime: (t: number) => void;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const tl = useMemo(() => buildTimeline(content), [content]);
  const dims = useMemo(() => formatDims(content.format, 960), [content.format]);
  const timeRef = useRef(time);
  timeRef.current = time;
  const [, setTick] = useState(0);

  // redraw when a paused video finishes seeking / gets its first frame
  useEffect(() => {
    if (!videos) return;
    const bump = () => setTick((n) => n + 1);
    const list = [...videos.values()];
    list.forEach((v) => (v.addEventListener("seeked", bump), v.addEventListener("loadeddata", bump)));
    return () => list.forEach((v) => (v.removeEventListener("seeked", bump), v.removeEventListener("loadeddata", bump)));
  }, [videos, videos?.size, assets]);

  // draw whenever anything changes (paused) — RAF loop while playing
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    if (!playing) {
      if (videos) syncVideos(videos, content, tl, Math.min(time, tl.total - 0.001), false);
      drawFrame(ctx, dims.w, dims.h, content, brand, assets, Math.min(time, tl.total - 0.001), { timeline: tl });
      return;
    }
    let raf = 0;
    let last = performance.now();
    let t = timeRef.current >= tl.total - 0.05 ? 0 : timeRef.current;
    const a = audioRef.current;
    if (a && audioUrl) {
      a.currentTime = t;
      void a.play().catch(() => undefined);
    }
    const loop = (now: number) => {
      t += (now - last) / 1000;
      last = now;
      if (t >= tl.total) {
        t = tl.total;
        setPlaying(false);
        onTime(0);
        return;
      }
      if (videos) syncVideos(videos, content, tl, t, true);
      drawFrame(ctx, dims.w, dims.h, content, brand, assets, t, { timeline: tl });
      onTime(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      a?.pause();
      if (videos) for (const v of videos.values()) v.pause();
    };
  }, [playing, content, brand, assets, dims, tl, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (playing) return;
    const c = canvasRef.current;
    if (!c) return;
    const t = Math.min(time, tl.total - 0.001);
    if (videos) syncVideos(videos, content, tl, t, false);
    drawFrame(c.getContext("2d")!, dims.w, dims.h, content, brand, assets, t, { timeline: tl });
  }); // every render: cheap, and catches video "seeked" redraws

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key === " " && !["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(el.tagName)) {
        e.preventDefault();
        setPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const seek = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * tl.total;
    setPlaying(false);
    onTime(t);
  };

  return (
    <div className={cx("flex flex-col items-center", className)}>
      <div className="relative w-full flex justify-center">
        <canvas
          ref={canvasRef}
          width={dims.w}
          height={dims.h}
          onClick={() => setPlaying((p) => !p)}
          className="rounded-[22px] shadow-2xl bg-ink cursor-pointer max-w-full"
          style={{ aspectRatio: `${dims.w}/${dims.h}`, height: "auto", maxHeight: "min(68vh, 760px)", width: dims.w >= dims.h ? "100%" : "auto" }}
        />
        {!ready && <div className="absolute inset-0 grid place-items-center text-ivory/80 text-sm">Učitavam fotografije…</div>}
        {!playing && ready && (
          <button onClick={() => setPlaying(true)} className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 size-16 rounded-full bg-white/85 backdrop-blur grid place-items-center shadow-xl hover:scale-105 transition" aria-label="Reproduciraj">
            <Play className="size-7 ml-1 text-ink" fill="currentColor" />
          </button>
        )}
      </div>
      <div className="w-full max-w-[520px] mt-4 flex items-center gap-3">
        <button onClick={() => setPlaying((p) => !p)} className="size-10 rounded-full bg-ink text-ivory grid place-items-center shrink-0" aria-label={playing ? "Pauza" : "Reproduciraj"}>
          {playing ? <Pause className="size-4" fill="currentColor" /> : <Play className="size-4 ml-0.5" fill="currentColor" />}
        </button>
        <div className="flex-1 relative h-8 cursor-pointer touch-none" onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), seek(e))} onPointerMove={(e) => e.buttons && seek(e)}>
          <div className="absolute top-1/2 -translate-y-1/2 inset-x-0 h-1.5 rounded-full bg-line overflow-hidden">
            <div className="h-full bg-gold" style={{ width: `${(time / tl.total) * 100}%` }} />
          </div>
          {tl.segments.slice(1).map((s) => (
            <span key={s.index} className="absolute top-1/2 -translate-y-1/2 w-px h-3 bg-ink/25" style={{ left: `${(s.start / tl.total) * 100}%` }} />
          ))}
          <span className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 size-3.5 rounded-full bg-white border-2 border-gold shadow" style={{ left: `${(time / tl.total) * 100}%` }} />
        </div>
        <span className="text-xs tabular-nums text-muted w-[74px] text-right">
          {fmtSec(time)} / {fmtSec(tl.total)}
        </span>
        <button onClick={() => (setPlaying(false), onTime(0))} className="size-8 rounded-full hover:bg-sand grid place-items-center text-muted" aria-label="Na početak">
          <RotateCcw className="size-4" />
        </button>
      </div>
      {audioUrl && <audio ref={audioRef} src={audioUrl} preload="auto" />}
    </div>
  );
}

/** Small static render of the Reel cover. */
export function CoverPreview({ content, brand, assets, ready, className }: { content: Content; brand: Brand; assets: Assets; ready: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dims = formatDims(content.format, 640);
  useEffect(() => {
    const c = ref.current;
    if (c) drawCoverImage(c.getContext("2d")!, dims.w, dims.h, content, brand, assets);
  }, [content, brand, assets, ready, dims.w, dims.h]);
  return <canvas ref={ref} width={dims.w} height={dims.h} className={cx("rounded-xl bg-ink", className)} style={{ aspectRatio: `${dims.w}/${dims.h}` }} />;
}
