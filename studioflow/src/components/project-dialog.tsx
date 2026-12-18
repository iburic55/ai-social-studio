"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CATEGORIES } from "@/lib/catalog";
import type { Category, Project } from "@/lib/types";
import { api } from "@/lib/client";
import { cx } from "@/lib/util";
import { Button, Field, inputCls, Modal, textareaCls, useToast } from "./ui";

export function NewProjectDialog({ open, onClose, then = "project" }: { open: boolean; onClose: () => void; then?: "project" | "create" }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<Category>("family");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async () => {
    if (!name.trim()) return setErr("Upišite naziv projekta.");
    setBusy(true);
    try {
      const { project } = await api<{ project: Project }>("/api/projects", { method: "POST", json: { name, category, notes: notes || undefined } });
      toast("Projekt je kreiran. Učitajte fotografije.");
      onClose();
      setName("");
      setNotes("");
      router.push(then === "create" ? `/create?project=${project.id}` : `/projects/${project.id}?upload=1`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Novi projekt"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Odustani
          </Button>
          <Button onClick={submit} loading={busy}>
            Kreiraj projekt
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <Field label="Naziv projekta">
          <input autoFocus className={inputCls} placeholder="npr. Obitelj Horvat — jesen na Učki" value={name} onChange={(e) => (setName(e.target.value), setErr(""))} onKeyDown={(e) => e.key === "Enter" && submit()} />
        </Field>
        <div>
          <div className="text-[13px] font-medium text-ink-3 mb-2">Kategorija fotografiranja</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={cx("rounded-xl border px-3 py-2.5 text-left transition", category === c.id ? "border-ink bg-ink text-ivory" : "border-line hover:border-[#d6cab6]")}
              >
                <div className="text-sm font-medium">{c.label}</div>
              </button>
            ))}
          </div>
        </div>
        <Field label="Bilješke (neobavezno)" hint="AI ih koristi za opise objava — npr. lokacija, atmosfera, povod.">
          <textarea className={textareaCls} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Zalazak sunca na Učki, dvoje djece, puno smijeha" />
        </Field>
        {err && <p className="text-sm text-danger">{err}</p>}
      </div>
    </Modal>
  );
}
