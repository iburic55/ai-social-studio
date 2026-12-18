"use client";
import { useEffect, useRef, useState } from "react";
import { ImageUp, Trash2 } from "lucide-react";
import { Button, ErrorBox, Field, PageHeader, Segmented, Spinner, inputCls, textareaCls, useToast } from "@/components/ui";
import { api, uploadFile, useApi } from "@/lib/client";
import { drawEndScreen, type Img } from "@/lib/render/frame";
import type { Brand } from "@/lib/types";

const PRESETS = [
  { name: "Bež & zlato", dark: "#16130f", accent: "#b8915a", light: "#f7f3ec" },
  { name: "Crno-bijelo", dark: "#0f0f0f", accent: "#d9d9d9", light: "#ffffff" },
  { name: "Terakota", dark: "#2b1d17", accent: "#c0714f", light: "#f6ede6" },
  { name: "Kadulja", dark: "#1d221c", accent: "#9aa98a", light: "#f2f3ee" },
  { name: "Ponoć", dark: "#121826", accent: "#c9a66b", light: "#f4f1ea" },
];

export default function BrandStudio() {
  const { data, error, reload, setData } = useApi<{ brand: Brand }>("/api/brand");
  const [b, setB] = useState<Brand | null>(null);
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    if (data) setB(data.brand);
  }, [data]);
  useEffect(() => {
    if (!b?.logoKey) return setLogo(null);
    const i = new Image();
    i.onload = () => setLogo(i);
    i.src = `/api/brand/logo?v=${b.logoVersion ?? 0}`;
  }, [b?.logoKey, b?.logoVersion]);
  useEffect(() => {
    if (!b || !canvas.current) return;
    const draw = () => drawEndScreen(canvas.current!.getContext("2d")!, b, { images: new Map(), logo: logo as unknown as Img }, 540, 960, 1);
    void document.fonts.ready.then(draw);
    draw();
  }, [b, logo]);

  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!b) return <Spinner />;
  const set = (patch: Partial<Brand>) => setB({ ...b, ...patch });

  const save = async () => {
    setBusy(true);
    try {
      const { logoKey: _l, logoVersion: _v, ...rest } = b;
      void _l;
      void _v;
      const r = await api<{ brand: Brand }>("/api/brand", { method: "PUT", json: rest });
      setData(r);
      toast("Postavke brenda su spremljene — koriste se u svim budućim exportima.");
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    } finally {
      setBusy(false);
    }
  };
  const uploadLogo = async (f?: File) => {
    if (!f) return;
    setLogoBusy(true);
    try {
      const r = (await uploadFile("/api/brand/logo", f, () => {})) as { brand: Brand };
      set({ logoKey: r.brand.logoKey, logoVersion: r.brand.logoVersion });
      toast("Logo je učitan.");
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "err");
    } finally {
      setLogoBusy(false);
    }
  };
  const removeLogo = async () => {
    const r = await api<{ brand: Brand }>("/api/brand/logo", { method: "DELETE" });
    set({ logoKey: r.brand.logoKey, logoVersion: r.brand.logoVersion });
  };

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Brand Studio"
        title="Vaš vizualni identitet"
        subtitle="Logo, boje, fontovi i završni ekran koriste se automatski u svakom Reelu, Storyju i carouselu."
        actions={
          <Button variant="gold" onClick={save} loading={busy}>
            Spremi promjene
          </Button>
        }
      />
      <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="space-y-6">
          <section className="card p-5 space-y-4">
            <h2 className="h-display text-2xl">Studio</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Naziv studija">
                <input className={inputCls} value={b.studioName} onChange={(e) => set({ studioName: e.target.value })} />
              </Field>
              <Field label="Ime za pozdrav na početnoj">
                <input className={inputCls} value={b.ownerName} onChange={(e) => set({ ownerName: e.target.value })} />
              </Field>
              <Field label="Web-adresa">
                <input className={inputCls} value={b.website} onChange={(e) => set({ website: e.target.value })} />
              </Field>
              <Field label="Instagram">
                <input className={inputCls} value={b.instagram} onChange={(e) => set({ instagram: e.target.value })} />
              </Field>
              <Field label="E-mail">
                <input className={inputCls} type="email" value={b.email} onChange={(e) => set({ email: e.target.value })} />
              </Field>
              <Field label="Telefon">
                <input className={inputCls} value={b.phone} onChange={(e) => set({ phone: e.target.value })} />
              </Field>
              <Field label="Područje rada" className="sm:col-span-2">
                <input className={inputCls} value={b.city} onChange={(e) => set({ city: e.target.value })} />
              </Field>
              <Field label="Slogan" className="sm:col-span-2">
                <input className={inputCls} value={b.tagline} onChange={(e) => set({ tagline: e.target.value })} />
              </Field>
              <Field label="Ton komunikacije (za AI opise)" className="sm:col-span-2" hint="Kako studio piše: lice, ton, izrazi koje volite ili izbjegavate.">
                <textarea className={textareaCls} rows={3} value={b.voice} onChange={(e) => set({ voice: e.target.value })} />
              </Field>
            </div>
          </section>

          <section className="card p-5 space-y-4">
            <h2 className="h-display text-2xl">Logo</h2>
            <div className="flex flex-wrap items-center gap-4">
              <div className="size-28 rounded-2xl checker grid place-items-center overflow-hidden border border-line">
                {logo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logo.src} alt="Logo" className="max-w-[90%] max-h-[90%] object-contain" />
                ) : (
                  <span className="text-xs text-muted">Nema loga</span>
                )}
              </div>
              <div className="space-y-2">
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="hidden" onChange={(e) => (uploadLogo(e.target.files?.[0]), (e.target.value = ""))} />
                <Button variant="secondary" loading={logoBusy} icon={<ImageUp className="size-4" />} onClick={() => fileRef.current?.click()}>
                  Učitaj logo
                </Button>
                {b.logoKey && (
                  <Button variant="ghost" size="sm" icon={<Trash2 className="size-4" />} onClick={removeLogo}>
                    Ukloni
                  </Button>
                )}
                <p className="text-xs text-muted max-w-xs">Preporuka: svijetli PNG s prozirnom pozadinom (prikazuje se preko fotografija i na tamnom završnom ekranu).</p>
              </div>
            </div>
          </section>

          <section className="card p-5 space-y-4">
            <h2 className="h-display text-2xl">Boje i fontovi</h2>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button key={p.name} onClick={() => set({ colorDark: p.dark, colorAccent: p.accent, colorLight: p.light })} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm hover:border-[#d6cab6]">
                  <span className="flex -space-x-1">
                    {[p.dark, p.accent, p.light].map((c) => (
                      <span key={c} className="size-4 rounded-full border border-white" style={{ background: c }} />
                    ))}
                  </span>
                  {p.name}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-3">
              {(
                [
                  ["colorDark", "Tamna (pozadina)"],
                  ["colorAccent", "Naglasak"],
                  ["colorLight", "Svijetla (tekst)"],
                ] as const
              ).map(([k, label]) => (
                <Field key={k} label={label}>
                  <div className="flex items-center gap-2 rounded-xl border border-line p-1.5">
                    <input type="color" value={b[k]} onChange={(e) => set({ [k]: e.target.value } as Partial<Brand>)} className="size-8 rounded-lg border-0 bg-transparent cursor-pointer" />
                    <input value={b[k]} onChange={(e) => set({ [k]: e.target.value } as Partial<Brand>)} className="w-full text-sm outline-none uppercase" maxLength={7} />
                  </div>
                </Field>
              ))}
            </div>
            <div className="flex flex-wrap gap-6">
              <div>
                <div className="text-[13px] font-medium mb-2">Font naslova</div>
                <Segmented value={b.headingFont} onChange={(v) => set({ headingFont: v })} options={[{ id: "serif", label: <span className="h-display text-base">Garamond</span> }, { id: "sans", label: "Inter" }]} />
              </div>
              <div>
                <div className="text-[13px] font-medium mb-2">Font teksta</div>
                <Segmented value={b.bodyFont} onChange={(v) => set({ bodyFont: v })} options={[{ id: "serif", label: <span className="h-display text-base">Garamond</span> }, { id: "sans", label: "Inter" }]} />
              </div>
            </div>
            <p className="text-xs text-muted">Vlastiti fontovi studija (upload .ttf/.otf): planirano za sljedeću verziju.</p>
          </section>

          <section className="card p-5 space-y-4">
            <h2 className="h-display text-2xl">Završni ekran videa</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Naslov">
                <input className={inputCls} value={b.endScreenTitle} onChange={(e) => set({ endScreenTitle: e.target.value })} />
              </Field>
              <Field label="Podnaslov / poziv">
                <input className={inputCls} value={b.endScreenSubtitle} onChange={(e) => set({ endScreenSubtitle: e.target.value })} />
              </Field>
            </div>
          </section>
        </div>

        <aside className="lg:sticky lg:top-10 space-y-3">
          <div className="eyebrow">Pregled završnog ekrana</div>
          <canvas ref={canvas} width={540} height={960} className="w-full max-w-[300px] mx-auto lg:mx-0 rounded-[22px] shadow-2xl" />
          <Button variant="gold" className="w-full max-w-[300px]" onClick={save} loading={busy}>
            Spremi promjene
          </Button>
        </aside>
      </div>
    </div>
  );
}
