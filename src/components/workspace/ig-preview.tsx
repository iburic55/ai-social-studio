"use client";
import { useEffect, useRef, useState } from "react";
import { Bookmark, ChevronLeft, ChevronRight, Heart, MessageCircle, MoreHorizontal, Send } from "lucide-react";
import { cx } from "@/components/ui";

/**
 * Realistic Instagram post / story frame inside a phone, so the user judges the
 * creative the way the audience will see it (crop, caption truncation, UI overlays).
 */
export function PhonePreview({
  images,
  format,
  handle,
  caption,
  index,
  onIndex,
  demo,
  className,
}: {
  images: string[];
  format: "feed" | "square" | "story";
  handle: string;
  caption?: string;
  index: number;
  onIndex: (i: number) => void;
  demo?: boolean;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const touch = useRef<number | null>(null);
  const n = images.length;
  const go = (d: number) => onIndex((index + d + n) % n);
  useEffect(() => {
    setExpanded(false);
  }, [caption]);
  const name = handle.replace(/^@/, "") || "brand";
  const ratio = format === "story" ? "aspect-[9/16]" : format === "square" ? "aspect-square" : "aspect-[4/5]";
  const swipe = {
    onTouchStart: (e: React.TouchEvent) => (touch.current = e.touches[0].clientX),
    onTouchEnd: (e: React.TouchEvent) => {
      if (touch.current == null) return;
      const dx = e.changedTouches[0].clientX - touch.current;
      if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
      touch.current = null;
    },
  };
  const Arrows = () =>
    n > 1 ? (
      <>
        <button type="button" aria-label="Prethodni slajd" onClick={() => go(-1)} className="absolute left-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-black shadow opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100">
          <ChevronLeft className="size-4" />
        </button>
        <button type="button" aria-label="Sljedeći slajd" onClick={() => go(1)} className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-black shadow opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100">
          <ChevronRight className="size-4" />
        </button>
      </>
    ) : null;

  return (
    <div className={cx("phone mx-auto w-full max-w-[340px] rounded-[44px] p-[10px]", className)}>
      <div className="relative overflow-hidden rounded-[36px] bg-white text-[13px] text-black dark:bg-black dark:text-white">
        <div className="absolute left-1/2 top-2 z-20 h-[22px] w-[92px] -translate-x-1/2 rounded-full bg-black" />
        {format === "story" ? (
          <div className={cx("group relative w-full select-none bg-black", ratio)} {...swipe}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={images[index]} alt={`Story ${index + 1}`} className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-x-3 top-9 z-10 flex gap-1">
              {images.map((_, i) => (
                <span key={i} className="h-[2px] flex-1 overflow-hidden rounded bg-white/35">
                  <span className={cx("block h-full bg-white", i < index ? "w-full" : i === index ? "w-1/2" : "w-0")} />
                </span>
              ))}
            </div>
            <div className="absolute inset-x-3 top-12 z-10 flex items-center gap-2 text-white">
              <span className="avatar size-7" />
              <b className="text-[12px]">{name}</b>
              <span className="text-[11px] opacity-70">2 h</span>
            </div>
            <button type="button" aria-label="Prethodni" className="absolute inset-y-0 left-0 w-1/3" onClick={() => go(-1)} />
            <button type="button" aria-label="Sljedeći" className="absolute inset-y-0 right-0 w-2/3" onClick={() => go(1)} />
            <div className="absolute inset-x-3 bottom-3 z-10 flex items-center gap-2">
              <div className="flex-1 rounded-full border border-white/60 px-3 py-2 text-[12px] text-white/80">Pošalji poruku</div>
              <Heart className="size-5 text-white" />
              <Send className="size-5 text-white" />
            </div>
          </div>
        ) : (
          <div className="pb-3 pt-9">
            <div className="flex items-center gap-2 px-3 pb-2">
              <span className="avatar size-8" />
              <div className="min-w-0 flex-1 leading-tight">
                <b className="text-[12.5px]">{name}</b>
                <div className="text-[11px] opacity-60">Sponzorirano</div>
              </div>
              <MoreHorizontal className="size-4" />
            </div>
            <div className={cx("group relative w-full select-none bg-neutral-900", ratio)} {...swipe}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={images[index]} alt={`Slajd ${index + 1}`} className="absolute inset-0 size-full object-cover" />
              {n > 1 && <span className="absolute right-2.5 top-2.5 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white">{index + 1}/{n}</span>}
              <Arrows />
            </div>
            <div className="flex items-center gap-3.5 px-3 pt-2.5">
              <Heart className="size-[22px]" />
              <MessageCircle className="size-[22px]" />
              <Send className="size-[22px]" />
              {n > 1 && (
                <div className="mx-auto flex gap-1">
                  {images.map((_, i) => <span key={i} className={cx("size-1.5 rounded-full", i === index ? "bg-[#0095f6]" : "bg-neutral-300 dark:bg-neutral-600")} />)}
                </div>
              )}
              <Bookmark className={cx("size-[22px]", n > 1 ? "" : "ml-auto")} />
            </div>
            {caption && (
              <div className="px-3 pt-2 text-[12.5px] leading-snug">
                <b>{name}</b>{" "}
                <span className="whitespace-pre-line">{expanded ? caption : caption.split("\n")[0].slice(0, 90)}</span>
                {!expanded && (caption.length > 90 || caption.includes("\n")) && (
                  <button type="button" className="ml-1 opacity-55" onClick={() => setExpanded(true)}>
                    … više
                  </button>
                )}
              </div>
            )}
            {demo && <div className="px-3 pt-1.5 text-[10.5px] font-medium uppercase tracking-wide text-amber-600">Demo · nije objavljeno</div>}
          </div>
        )}
      </div>
    </div>
  );
}
