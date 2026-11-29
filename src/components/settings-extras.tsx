"use client";
import Link from "next/link";
import { Gauge, Moon } from "lucide-react";
import { ThemeToggle } from "./theme";

/** Small second row on the settings page: theme + pointer to the protected admin panel. */
export function SettingsExtras() {
  return (
    <div className="mt-4 grid gap-4 md:grid-cols-2">
      <div className="flex items-center gap-3 rounded-2xl border border-line bg-panel p-4">
        <span className="grid size-9 place-items-center rounded-xl bg-violet/12 text-violet"><Moon className="size-[18px]" /></span>
        <span className="flex-1">
          <span className="block text-[13.5px] font-medium">Tema</span>
          <span className="block text-[12px] text-muted">Svijetla, tamna ili prema sustavu</span>
        </span>
        <div className="w-40"><ThemeToggle compact /></div>
      </div>
      <Link href="/admin" className="card-hover flex items-center gap-3 rounded-2xl border border-line bg-panel p-4">
        <span className="grid size-9 place-items-center rounded-xl bg-review/12 text-review"><Gauge className="size-[18px]" /></span>
        <span className="flex-1">
          <span className="block text-[13.5px] font-medium">Admin · limiti i API ključevi</span>
          <span className="block text-[12px] text-muted">Zaštićeno lozinkom; tamo su i ove postavke</span>
        </span>
        <span className="text-[13px] text-lime">Otvori →</span>
      </Link>
    </div>
  );
}
