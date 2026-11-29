"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AlertTriangle, Copy, ExternalLink, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { api, Button, Card, cx, useToast } from "./ui";

/** Dialogs render into <body> and swallow clicks, so they never trigger the <Link> card they were opened from. */
function Overlay({ children, onBackdrop, danger }: { children: ReactNode; onBackdrop: () => void; danger?: boolean }) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-scrim/60 p-4 backdrop-blur-sm"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.target === e.currentTarget && onBackdrop()}
      role="dialog"
      aria-modal="true"
    >
      <div className={cx("w-full max-w-md rounded-2xl border bg-panel p-5 shadow-2xl", danger ? "border-fail/30" : "border-line-strong")}>{children}</div>
    </div>,
    document.body,
  );
}

/* ───────── confirm dialog: type the name to delete ───────── */

export function ConfirmDelete({
  title,
  name,
  items,
  cascadeLabel,
  onCancel,
  onConfirm,
}: {
  title: string;
  name: string;
  items: string[];
  cascadeLabel?: string;
  onCancel: () => void;
  onConfirm: (cascade: boolean) => Promise<void>;
}) {
  const [typed, setTyped] = useState("");
  const [cascade, setCascade] = useState(false);
  const [busy, setBusy] = useState(false);
  const ok = typed.trim() === name.trim() && (!cascadeLabel || cascade);
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && !busy && onCancel();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [busy, onCancel]);
  return (
    <Overlay danger onBackdrop={() => !busy && onCancel()}>
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-fail/15 text-fail"><AlertTriangle className="size-5" /></span>
          <div className="min-w-0">
            <h3 className="font-display text-[17px] font-semibold">{title}</h3>
            <p className="mt-1 text-[13px] text-muted">Ova radnja je trajna i ne može se poništiti. Obrisat će se:</p>
          </div>
        </div>
        <ul className="mt-3 space-y-1 rounded-lg bg-raised px-3.5 py-2.5 text-[13px] text-muted">
          {items.map((i) => <li key={i}>• {i}</li>)}
        </ul>
        {cascadeLabel && (
          <label className="mt-3 flex items-start gap-2 rounded-lg border border-fail/25 bg-fail/5 p-2.5 text-[13px]">
            <input type="checkbox" className="mt-0.5 accent-[#ef4444]" checked={cascade} onChange={(e) => setCascade(e.target.checked)} />
            <span>{cascadeLabel}</span>
          </label>
        )}
        <label className="mt-3 block text-[12.5px] text-muted">
          Za potvrdu upiši naziv: <b className="text-fg">{name}</b>
          <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ok && !busy && document.getElementById("confirm-delete-btn")?.click()} className="mt-1.5 h-10 w-full rounded-lg border border-line-strong bg-ink px-3 text-sm text-fg outline-none focus:border-fail/60" />
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>Odustani</Button>
          <Button
            id="confirm-delete-btn"
            variant="danger"
            disabled={!ok}
            loading={busy}
            icon={<Trash2 className="size-4" />}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm(cascade);
              } finally {
                setBusy(false);
              }
            }}
          >
            Trajno obriši
          </Button>
        </div>
    </Overlay>
  );
}

/* ───────── rename dialog ───────── */

function RenameDialog({ title, value, onCancel, onSave }: { title: string; value: string; onCancel: () => void; onSave: (v: string) => Promise<void> }) {
  const [v, setV] = useState(value);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!v.trim() || v.trim() === value) return onCancel();
    setBusy(true);
    try {
      await onSave(v.trim());
    } finally {
      setBusy(false);
    }
  };
  return (
    <Overlay onBackdrop={onCancel}>
        <h3 className="font-display text-[17px] font-semibold">{title}</h3>
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") onCancel(); }} maxLength={120} className="mt-3 h-10 w-full rounded-lg border border-line-strong bg-ink px-3 text-sm outline-none focus:border-lime/50" />
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>Odustani</Button>
          <Button variant="primary" loading={busy} onClick={save}>Spremi</Button>
        </div>
    </Overlay>
  );
}

/* ───────── ⋯ menu (works inside <Link> cards) ───────── */

type Item = { label: string; icon: typeof Copy; onClick: () => void; danger?: boolean };

function Menu({ items, className }: { items: Item[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  const stop = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div ref={ref} className={cx("relative", className)} onClick={stop}>
      <button type="button" aria-label="Radnje" title="Radnje" onClick={() => setOpen(!open)} className="grid size-8 place-items-center rounded-lg border border-line-strong bg-ink/80 text-muted backdrop-blur hover:text-fg">
        <MoreHorizontal className="size-4" />
      </button>
      {open && (
        <div className="absolute left-0 top-9 z-30 w-52 overflow-hidden rounded-xl border border-line-strong bg-panel py-1 shadow-2xl">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
              className={cx("flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] hover:bg-raised", it.danger ? "text-fail" : "text-fg")}
            >
              <it.icon className="size-4" /> {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ───────── campaign actions ───────── */

export function CampaignActions({ id, name, slides, concepts, variant = "menu", afterDelete = "/" }: { id: string; name: string; slides: number; concepts: number; variant?: "menu" | "buttons"; afterDelete?: string }) {
  const router = useRouter();
  const toast = useToast();
  const [dlg, setDlg] = useState<"" | "delete" | "rename">("");
  const duplicate = async () => {
    try {
      const c = await api<{ id: string; name: string }>(`/api/campaigns/${id}/duplicate`, { method: "POST" });
      toast(`Napravljena kopija „${c.name}” — bez generiranog sadržaja, spremna za autopilot.`);
      router.push(`/campaigns/${c.id}`);
    } catch (e) {
      toast((e as Error).message, "err");
    }
  };
  const items: Item[] = [
    { label: "Otvori", icon: ExternalLink, onClick: () => router.push(`/campaigns/${id}`) },
    { label: "Preimenuj", icon: Pencil, onClick: () => setDlg("rename") },
    { label: "Dupliciraj (isti brief)", icon: Copy, onClick: duplicate },
    { label: "Obriši kampanju", icon: Trash2, onClick: () => setDlg("delete"), danger: true },
  ];
  return (
    <>
      {variant === "menu" ? (
        <Menu items={items} />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" icon={<Pencil className="size-3.5" />} onClick={() => setDlg("rename")}>Preimenuj</Button>
          <Button size="sm" icon={<Copy className="size-3.5" />} onClick={duplicate}>Dupliciraj</Button>
          <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} onClick={() => setDlg("delete")}>Obriši</Button>
        </div>
      )}
      {dlg === "rename" && (
        <RenameDialog
          title="Preimenuj kampanju"
          value={name}
          onCancel={() => setDlg("")}
          onSave={async (v) => {
            try {
              await api(`/api/campaigns/${id}`, { method: "PATCH", json: { name: v } });
              toast("Kampanja preimenovana");
              setDlg("");
              if (window.location.pathname.startsWith(`/campaigns/${id}`)) window.location.reload();
              else router.refresh();
            } catch (e) {
              toast((e as Error).message, "err");
            }
          }}
        />
      )}
      {dlg === "delete" && (
        <ConfirmDelete
          title={`Obrisati kampanju „${name}”?`}
          name={name}
          items={[`${concepts} objav${concepts === 1 ? "a" : "e"} (koncepti, captioni i povijest verzija)`, `${slides} slajdova i generirane pozadine`, "QA provjere, odobrenja, povijest izvođenja i exporti (ZIP)"]}
          onCancel={() => setDlg("")}
          onConfirm={async () => {
            try {
              await api(`/api/campaigns/${id}`, { method: "DELETE" });
              toast(`Kampanja „${name}” obrisana`);
              setDlg("");
              // full navigation: guarantees every list (server-rendered) shows the fresh state
              window.location.assign(afterDelete);
            } catch (e) {
              toast((e as Error).message, "err");
            }
          }}
        />
      )}
    </>
  );
}

/* ───────── brand actions ───────── */

export function BrandActions({ id, name, campaigns, products, assets, variant = "menu" }: { id: string; name: string; campaigns: number; products: number; assets: number; variant?: "menu" | "danger-zone" }) {
  const router = useRouter();
  const toast = useToast();
  const [dlg, setDlg] = useState(false);
  const dialog = dlg && (
    <ConfirmDelete
      title={`Obrisati brend „${name}”?`}
      name={name}
      items={[`profil brenda, paleta i AI analiza`, `${products} proizvoda i istraženi podaci`, `${assets} asseta (logo, packshotovi) i izvori`, ...(campaigns ? [`${campaigns} kampanj${campaigns === 1 ? "a" : "e"} sa svim objavama`] : [])]}
      cascadeLabel={campaigns ? `Razumijem da se brišu i sve kampanje ovog brenda (${campaigns}).` : undefined}
      onCancel={() => setDlg(false)}
      onConfirm={async (cascade) => {
        try {
          await api(`/api/brands/${id}${cascade ? "?cascade=1" : ""}`, { method: "DELETE" });
          toast(`Brend „${name}” obrisan`);
          setDlg(false);
          window.location.assign("/brands");
        } catch (e) {
          toast((e as Error).message, "err");
        }
      }}
    />
  );
  if (variant === "danger-zone")
    return (
      <Card className="border-fail/25 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fail">Opasna zona</div>
            <div className="mt-1 font-medium">Obriši brend</div>
            <p className="text-[13px] text-muted">Trajno briše profil, proizvode, assete i izvore{campaigns ? ` te ${campaigns} kampanj${campaigns === 1 ? "u" : "e"}` : ""}.</p>
          </div>
          <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => setDlg(true)}>Obriši brend</Button>
        </div>
        {dialog}
      </Card>
    );
  return (
    <>
      <Menu
        items={[
          { label: "Otvori", icon: ExternalLink, onClick: () => router.push(`/brands/${id}`) },
          { label: "Obriši brend", icon: Trash2, onClick: () => setDlg(true), danger: true },
        ]}
      />
      {dialog}
    </>
  );
}
