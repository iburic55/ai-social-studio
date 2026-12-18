"use client";
import { ImageIcon } from "lucide-react";
import { mediaUrl } from "@/lib/client";
import { cx } from "@/lib/util";

/** Lazy thumbnail of an uploaded media item (derived JPEG, never the original). */
export function Thumb({ id, className, alt = "" }: { id?: string; className?: string; alt?: string }) {
  if (!id)
    return (
      <div className={cx("bg-sand grid place-items-center text-muted", className)}>
        <ImageIcon className="size-6" />
      </div>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={mediaUrl(id)} alt={alt} loading="lazy" decoding="async" className={cx("object-cover bg-sand", className)} draggable={false} />;
}
