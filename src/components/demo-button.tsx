"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FlaskConical } from "lucide-react";
import { api, Button, useToast } from "./ui";

export function DemoButton({ primary }: { primary?: boolean }) {
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const toast = useToast();
  return (
    <Button
      variant={primary ? "primary" : "secondary"}
      loading={loading}
      icon={<FlaskConical className="size-4" />}
      onClick={async () => {
        if (!confirm("Učitati GymBeam demo? Postojeći demo projekt bit će zamijenjen. Pipeline (vizuali + QA) traje 15–60 s.")) return;
        setLoading(true);
        try {
          const r = await api<{ campaignId: string; warnings: string[] }>("/api/demo", { method: "POST" });
          toast(r.warnings.length ? `Demo učitan uz ${r.warnings.length} upozorenja` : "Demo učitan");
          router.push(`/campaigns/${r.campaignId}`);
          router.refresh();
        } catch (e) {
          toast((e as Error).message, "err");
        } finally {
          setLoading(false);
        }
      }}
    >
      {loading ? "Pripremam demo…" : "Učitaj GymBeam demo"}
    </Button>
  );
}
