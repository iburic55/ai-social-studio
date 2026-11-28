"use client";
import { useState } from "react";
import { Button, Field, Input, Textarea } from "./ui";

export type BrandFormValue = {
  name: string;
  instagramHandle: string;
  website: string;
  market: string;
  targetAudience: string;
  productsText: string;
  campaignGoal: string;
  toneOfVoice: string;
  competitors: string[];
  visualReferences: string[];
  avoidWords: string[];
  brandHashtags: string[];
};

export const emptyBrand: BrandFormValue = {
  name: "", instagramHandle: "", website: "", market: "Hrvatska", targetAudience: "", productsText: "", campaignGoal: "", toneOfVoice: "",
  competitors: [], visualReferences: [], avoidWords: [], brandHashtags: [],
};

const lines = (s: string) => s.split(/\n|,(?=\s*\S)/).map((x) => x.trim()).filter(Boolean);

export function BrandForm({ initial, onSubmit, submitLabel = "Spremi brend" }: { initial: BrandFormValue; onSubmit: (v: BrandFormValue) => Promise<void>; submitLabel?: string }) {
  const [v, setV] = useState(initial);
  const [lists, setLists] = useState({
    competitors: initial.competitors.join("\n"),
    visualReferences: initial.visualReferences.join("\n"),
    avoidWords: initial.avoidWords.join(", "),
    brandHashtags: initial.brandHashtags.join(" "),
  });
  const [saving, setSaving] = useState(false);
  const set = (k: keyof BrandFormValue) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        try {
          await onSubmit({
            ...v,
            competitors: lines(lists.competitors),
            visualReferences: lines(lists.visualReferences),
            avoidWords: lines(lists.avoidWords),
            brandHashtags: lists.brandHashtags.split(/\s+/).filter(Boolean).map((t) => (t.startsWith("#") ? t : `#${t}`)),
          });
        } finally {
          setSaving(false);
        }
      }}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Naziv brenda *">
          <Input required value={v.name} onChange={set("name")} placeholder="npr. GymBeam Hrvatska" />
        </Field>
        <Field label="Instagram profil" hint="Automatski dohvat feeda nije moguć bez Meta Graph API-ja — dodaj primjere objava kao vizualne reference.">
          <Input value={v.instagramHandle} onChange={set("instagramHandle")} placeholder="@brend" />
        </Field>
        <Field label="Web-stranica">
          <Input type="url" value={v.website} onChange={set("website")} placeholder="https://..." />
        </Field>
        <Field label="Tržište">
          <Input value={v.market} onChange={set("market")} />
        </Field>
      </div>
      <Field label="Ciljana publika">
        <Textarea value={v.targetAudience} onChange={set("targetAudience")} placeholder="Tko su, što ih motivira, gdje su u funnelu" />
      </Field>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Proizvodi (opis)" hint="Konkretne proizvode s URL-om službene stranice dodaješ nakon spremanja.">
          <Textarea value={v.productsText} onChange={set("productsText")} />
        </Field>
        <Field label="Kampanjski cilj">
          <Textarea value={v.campaignGoal} onChange={set("campaignGoal")} />
        </Field>
        <Field label="Ton komunikacije">
          <Textarea value={v.toneOfVoice} onChange={set("toneOfVoice")} />
        </Field>
        <Field label="Konkurenti" hint="Jedan po retku; URL-ovi se dohvaćaju kao izvori.">
          <Textarea value={lists.competitors} onChange={(e) => setLists({ ...lists, competitors: e.target.value })} />
        </Field>
        <Field label="Vizualne reference (URL-ovi)" hint="Jedan po retku.">
          <Textarea value={lists.visualReferences} onChange={(e) => setLists({ ...lists, visualReferences: e.target.value })} />
        </Field>
        <div className="space-y-4">
          <Field label="Brand hashtagovi">
            <Input value={lists.brandHashtags} onChange={(e) => setLists({ ...lists, brandHashtags: e.target.value })} placeholder="#Brend #BrendHR" />
          </Field>
          <Field label="Izrazi koje brend ne koristi" hint="Odvojeno zarezom — QA ih blokira.">
            <Input value={lists.avoidWords} onChange={(e) => setLists({ ...lists, avoidWords: e.target.value })} placeholder="garantirano, čudo" />
          </Field>
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="submit" variant="primary" loading={saving}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
