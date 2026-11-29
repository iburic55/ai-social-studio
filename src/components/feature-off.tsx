"use client";
import Link from "next/link";
import { Power } from "lucide-react";
import type { FeatureKey } from "@/lib/features";
import { EXTRAS } from "@/lib/features";
import { useFeatures } from "./features";
import { Button } from "./ui";

/** Shown on a page whose feature is switched off: one click turns it on. */
export function FeatureOff({ k }: { k: FeatureKey }) {
  const { set } = useFeatures();
  const f = EXTRAS.find((x) => x.key === k)!;
  return (
    <div className="grid min-h-[60vh] place-items-center px-5">
      <div className="max-w-md rounded-3xl border border-line bg-panel p-7 text-center">
        <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-raised text-subtle"><Power className="size-6" /></span>
        <h1 className="font-display text-xl font-bold">{f.label} je isključen</h1>
        <p className="mt-1.5 text-[13.5px] text-muted">{f.desc}. Ovo je dodatak izvan zadatka; uključuje se u Postavkama.</p>
        <div className="mt-5 flex justify-center gap-2">
          <Button variant="primary" onClick={() => set(k, true)}>Uključi</Button>
          <Link href="/settings" className="inline-flex h-10 items-center rounded-lg border border-line-strong bg-raised px-4 text-sm hover:border-subtle">Postavke</Link>
        </div>
      </div>
    </div>
  );
}
