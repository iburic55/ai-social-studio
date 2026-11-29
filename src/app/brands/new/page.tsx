"use client";
import { useRouter } from "next/navigation";
import { BrandForm, emptyBrand } from "@/components/brand-form";
import { PageHeader } from "@/components/page";
import { api, Card, useToast } from "@/components/ui";

export default function NewBrandPage() {
  const router = useRouter();
  const toast = useToast();
  return (
    <div className="mx-auto max-w-4xl px-5 py-8 lg:px-10 lg:py-10">
      <PageHeader eyebrow="Brand onboarding · 1/2" title="Novi brend" subtitle="Upiši web i Instagram, AI popuni ostalo. Logo, packshotove i proizvode dodaješ nakon spremanja." />
      <Card className="p-6">
        <BrandForm
          initial={emptyBrand}
          submitLabel="Spremi i nastavi"
          onSubmit={async (v) => {
            try {
              const b = await api<{ id: string }>("/api/brands", { method: "POST", json: v });
              toast("Brend spremljen");
              router.push(`/brands/${b.id}`);
            } catch (e) {
              toast((e as Error).message, "err");
            }
          }}
        />
      </Card>
    </div>
  );
}
