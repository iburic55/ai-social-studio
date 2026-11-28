"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import type { Brand, Product } from "@/lib/domain/schemas";
import { PageHeader } from "@/components/page";
import { api, Button, Card, Field, Input, Notice, Select, Textarea, cx, useToast } from "@/components/ui";

const FORMATS = [
  ["feed", "Feed portrait 1080×1350"],
  ["square", "Square 1080×1080"],
  ["story", "Story 1080×1920"],
] as const;
const STYLES = [
  ["editorial-dark", "Editorial dark (charcoal + akcent)"],
  ["lime-pop", "Accent pop (puna boja akcenta)"],
  ["mono-minimal", "Mono minimal (svijetlo)"],
] as const;

function NewCampaign() {
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const [brands, setBrands] = useState<Brand[] | null>(null);
  const [brandId, setBrandId] = useState(sp.get("brand") ?? "");
  const [products, setProducts] = useState<Product[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [brief, setBrief] = useState({ objective: "", audience: "", insight: "", constraints: "Ne izmišljati sastav, doziranje, cijene, certifikate, rezultate ni recenzije. Ambalaža isključivo iz službenog packshota.", tone: "", visualStyle: "editorial-dark", formats: ["feed"] as string[] });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<Brand[]>("/api/brands").then((b) => {
      setBrands(b);
      if (!brandId && b[0]) setBrandId(b[0].id);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!brandId) return;
    api<{ products: Product[]; brand: Brand }>(`/api/brands/${brandId}`).then((d) => {
      setProducts(d.products);
      setSelected(d.products.map((p) => p.id));
      setBrief((b) => ({ ...b, objective: b.objective || d.brand.campaignGoal, audience: b.audience || d.brand.targetAudience, tone: b.tone || d.brand.toneOfVoice }));
    });
  }, [brandId]);

  if (brands && brands.length === 0)
    return (
      <div className="mx-auto max-w-3xl px-5 py-10">
        <Notice tone="info">Najprije dodaj brend. <Link href="/brands/new" className="underline">Brand onboarding →</Link></Notice>
      </div>
    );
  const set = (k: keyof typeof brief) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setBrief({ ...brief, [k]: e.target.value });
  return (
    <div className="mx-auto max-w-4xl px-5 py-8 lg:px-10 lg:py-10">
      <PageHeader eyebrow="Faza 01 · Brand briefing" title="Nova kampanja" subtitle="Brief je ulaz za sve AI faze. Možeš ga kasnije mijenjati — zavisne faze bit će označene kao zastarjele." />
      <Card className="p-6">
        <form
          className="space-y-5"
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            try {
              const c = await api<{ id: string }>("/api/campaigns", { method: "POST", json: { brandId, name, productIds: selected, brief } });
              toast("Kampanja kreirana");
              router.push(`/campaigns/${c.id}`);
            } catch (err) {
              toast((err as Error).message, "err");
            } finally {
              setSaving(false);
            }
          }}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Brend *">
              <Select value={brandId} onChange={(e) => setBrandId(e.target.value)} required>
                {(brands ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </Field>
            <Field label="Naziv kampanje *"><Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="npr. Proljeće 2027 — protein edukacija" /></Field>
          </div>
          <Field label="Kampanjski cilj *"><Input required value={brief.objective} onChange={set("objective")} /></Field>
          <Field label="Ciljana publika *"><Textarea required value={brief.audience} onChange={set("audience")} /></Field>
          <Field label="Audience insight / problem"><Textarea value={brief.insight} onChange={set("insight")} /></Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Ton komunikacije"><Textarea value={brief.tone} onChange={set("tone")} /></Field>
            <Field label="Obvezna ograničenja"><Textarea value={brief.constraints} onChange={set("constraints")} /></Field>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Formati">
              <div className="flex flex-col gap-2 pt-1">
                {FORMATS.map(([k, label]) => (
                  <label key={k} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="accent-lime" checked={brief.formats.includes(k)} onChange={(e) => setBrief({ ...brief, formats: e.target.checked ? [...brief.formats, k] : brief.formats.filter((f) => f !== k) })} />
                    {label}
                  </label>
                ))}
              </div>
            </Field>
            <Field label="Vizualni stil">
              <Select value={brief.visualStyle} onChange={set("visualStyle")}>{STYLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
            </Field>
          </div>
          <Field label="Proizvodi u kampanji" hint={products.length ? "Podaci o proizvodima izvlače se sa službenih stranica u fazi Product research." : "Brend nema proizvoda — dodaj ih u Brand onboardingu."}>
            <div className="flex flex-wrap gap-2 pt-1">
              {products.map((p) => (
                <button type="button" key={p.id} onClick={() => setSelected(selected.includes(p.id) ? selected.filter((x) => x !== p.id) : [...selected, p.id])} className={cx("rounded-lg border px-3 py-1.5 text-[13px]", selected.includes(p.id) ? "border-lime/50 bg-lime/10 text-lime" : "border-line-strong text-muted")}>
                  {p.name}
                </button>
              ))}
            </div>
          </Field>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" loading={saving} disabled={!brief.formats.length}>Kreiraj kampanju</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense>
      <NewCampaign />
    </Suspense>
  );
}
